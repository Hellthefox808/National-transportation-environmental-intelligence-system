"""Bounded MongoDB Atlas metadata persistence adapter.

Data Ownership Boundary:
- PostgreSQL (RDS / Supabase) owns emission_factors, emission_records, geospatial nodes, and audit.
- MongoDB Atlas is strictly optional and limited to flexible document metadata:
  1. `ingestion_manifests` (Stata .dta schemas, variable labels, upload provenance checksums)
  2. `methodology_documents` (versioned methodology notes and calculation lineage docs)
- MONGODB_URI must remain server-only and must never be exposed to NEXT_PUBLIC_* env vars.
"""

from datetime import datetime, timezone
import re
from typing import Any, Dict, List, Optional

from app.core.config import settings

ALLOWED_COLLECTIONS = frozenset({"ingestion_manifests", "methodology_documents"})
SAFE_DOC_ID_RE = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")

COLLECTION_VALIDATORS: Dict[str, Dict[str, Any]] = {
    "ingestion_manifests": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "filename",
                "variable_count",
                "record_count",
                "sha256_checksum",
                "provenance_class",
                "synthetic_only",
                "created_at",
            ],
            "properties": {
                "filename": {"bsonType": "string"},
                "variable_count": {"bsonType": "int", "minimum": 0},
                "record_count": {"bsonType": "int", "minimum": 0},
                "sha256_checksum": {"bsonType": "string"},
                "provenance_class": {"enum": ["ESTIMATED", "MODELLED"]},
                "synthetic_only": {"bsonType": "bool"},
            },
        }
    },
    "methodology_documents": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "document_key",
                "methodology_version",
                "title",
                "synthetic_only",
                "created_at",
            ],
            "properties": {
                "document_key": {"bsonType": "string"},
                "methodology_version": {"bsonType": "string"},
                "title": {"bsonType": "string"},
                "synthetic_only": {"bsonType": "bool"},
            },
        }
    },
}


class MongoMetadataClient:
    """Thread-safe lazy singleton wrapper around PyMongo for bounded document metadata."""

    _client: Any = None
    _indexes_initialized: bool = False

    @classmethod
    def reset_client(cls) -> None:
        if cls._client is not None:
            try:
                cls._client.close()
            finally:
                cls._client = None
        cls._indexes_initialized = False

    @staticmethod
    def is_configured(uri: Optional[str] = None) -> bool:
        target = uri if uri is not None else settings.MONGODB_URI
        return bool(target and target.strip())

    @classmethod
    def status_summary(cls) -> str:
        if not cls.is_configured():
            return "disabled"
        try:
            import pymongo  # noqa: F401
        except ImportError:
            return "driver_missing"
        return "configured"

    @classmethod
    def validate_collection(cls, collection_name: str) -> str:
        if collection_name not in ALLOWED_COLLECTIONS:
            allowed = ", ".join(sorted(ALLOWED_COLLECTIONS))
            raise ValueError(
                f"Collection '{collection_name}' outside bounded Mongo scope ({allowed})."
            )
        return collection_name

    @classmethod
    def _get_database(cls):
        if not cls.is_configured():
            raise RuntimeError("MONGODB_URI is not configured.")
        import pymongo

        if cls._client is None:
            uri = (settings.MONGODB_URI or "").strip()
            use_tls = uri.startswith("mongodb+srv://") or not settings.is_development
            cls._client = pymongo.MongoClient(
                uri,
                tls=use_tls,
                serverSelectionTimeoutMS=3000,
                connectTimeoutMS=3000,
                socketTimeoutMS=5000,
                maxPoolSize=20,
                retryWrites=True,
                retryReads=True,
            )
        return cls._client[settings.MONGODB_DB_NAME]

    @classmethod
    def ensure_collection_indexes(cls, db: Any = None) -> None:
        """Create idempotent unique and TTL indexes across allowlisted collections."""
        target_db = db if db is not None else cls._get_database()
        target_db["ingestion_manifests"].create_index(
            [("sha256_checksum", 1)], unique=True, name="uq_ingestion_sha256"
        )
        target_db["ingestion_manifests"].create_index(
            [("created_at", -1)], name="ix_ingestion_created_at"
        )
        target_db["ingestion_manifests"].create_index(
            [("expires_at", 1)], expireAfterSeconds=0, name="ttl_ingestion_expires_at"
        )
        target_db["methodology_documents"].create_index(
            [("document_key", 1), ("methodology_version", 1)],
            unique=True,
            name="uq_methodology_key_version",
        )
        cls._indexes_initialized = True

    @classmethod
    def ping(cls) -> str:
        if not cls.is_configured():
            return "disabled"
        try:
            db = cls._get_database()
            db.command("ping")
            return "connected"
        except ImportError:
            return "driver_missing"
        except Exception:
            return "degraded"

    @classmethod
    def record_ingestion_manifest(
        cls,
        filename: str,
        variables: List[str],
        record_count: int,
        sha256_checksum: str,
        actor_id: str,
        db: Any = None,
    ) -> Optional[str]:
        """Idempotently upsert bounded Stata ingestion metadata keyed by sha256_checksum."""
        if db is None and not cls.is_configured():
            return None
        if not SAFE_DOC_ID_RE.match(sha256_checksum):
            raise ValueError("Invalid sha256_checksum format.")
        collection_name = cls.validate_collection("ingestion_manifests")
        target_db = db if db is not None else cls._get_database()
        if not cls._indexes_initialized:
            cls.ensure_collection_indexes(target_db)
        payload: Dict[str, Any] = {
            "filename": filename,
            "variable_count": len(variables),
            "variables": list(variables[:256]),
            "record_count": int(record_count),
            "sha256_checksum": sha256_checksum,
            "actor_id": actor_id,
            "provenance_class": "ESTIMATED",
            "synthetic_only": settings.SYNTHETIC_DATA_ONLY,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        result = target_db[collection_name].update_one(
            {"sha256_checksum": sha256_checksum},
            {"$setOnInsert": payload},
            upsert=True,
        )
        if getattr(result, "upserted_id", None) is not None:
            return str(result.upserted_id)
        return sha256_checksum

    @classmethod
    def upsert_methodology_document(
        cls,
        document_key: str,
        methodology_version: str,
        title: str,
        summary: str,
        actor_id: str,
        db: Any = None,
    ) -> Optional[str]:
        """Version-controlled upsert for methodology documentation metadata."""
        if db is None and not cls.is_configured():
            return None
        if not SAFE_DOC_ID_RE.match(document_key) or not SAFE_DOC_ID_RE.match(methodology_version):
            raise ValueError("Invalid document_key or methodology_version.")
        collection_name = cls.validate_collection("methodology_documents")
        target_db = db if db is not None else cls._get_database()
        if not cls._indexes_initialized:
            cls.ensure_collection_indexes(target_db)
        doc_payload: Dict[str, Any] = {
            "document_key": document_key,
            "methodology_version": methodology_version,
            "title": title,
            "summary": summary,
            "actor_id": actor_id,
            "synthetic_only": settings.SYNTHETIC_DATA_ONLY,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        result = target_db[collection_name].update_one(
            {"document_key": document_key, "methodology_version": methodology_version},
            {"$setOnInsert": doc_payload},
            upsert=True,
        )
        if getattr(result, "upserted_id", None) is not None:
            return str(result.upserted_id)
        return f"{document_key}:{methodology_version}"

    @classmethod
    def list_documents(
        cls, collection_name: str, limit: int = 25, db: Any = None
    ) -> List[Dict[str, Any]]:
        """Query allowlisted metadata documents cleanly with bounded page size."""
        validated = cls.validate_collection(collection_name)
        if db is None and not cls.is_configured():
            return []
        bounded_limit = max(1, min(limit, 100))
        target_db = db if db is not None else cls._get_database()
        cursor = target_db[validated].find({}, {"_id": 0}).sort("created_at", -1).limit(
            bounded_limit
        )
        return list(cursor)
