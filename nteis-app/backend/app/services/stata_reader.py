"""Stata .dta file reader service.

Reads Stata data files (.dta) using pandas/pyreadstat. All data handled here is
treated as synthetic prototype data only — no live government database
access, no real citizen location histories.
"""

import hashlib
import math
from pathlib import Path
from typing import TYPE_CHECKING, Any, Dict, List, Optional

if TYPE_CHECKING:
    import pandas as pd

DATA_DIR = Path(__file__).resolve().parents[2] / "data"


def _import_pandas():
    try:
        import pandas as pd  # type: ignore
        return pd
    except Exception as exc:  # pragma: no cover - OS policy / missing binary guard
        raise ValueError(
            f"Stata DataFrame parser unavailable in this runtime: {exc}"
        ) from exc


class StataReader:
    """Service for reading Stata .dta files safely."""

    @classmethod
    def resolve_safe_path(cls, filename: str) -> Path:
        """Resolve a .dta filename strictly within DATA_DIR to prevent path traversal."""
        if not filename or "/" in filename or "\\" in filename or ".." in filename:
            raise ValueError("Invalid Stata filename.")
        safe_name = Path(filename).name
        if safe_name != filename or not safe_name.endswith(".dta"):
            raise ValueError("Only direct .dta filenames are permitted.")
        base_dir = DATA_DIR.resolve()
        candidate = (base_dir / safe_name).resolve()
        if not candidate.is_relative_to(base_dir):
            raise ValueError("Path escapes authorized Stata data directory.")
        return candidate

    @classmethod
    def compute_sha256(cls, data: bytes) -> str:
        """Compute deterministic SHA-256 digest for upload provenance."""
        return hashlib.sha256(data).hexdigest()

    @classmethod
    def list_dta_files(cls) -> List[str]:
        """List all .dta files in the data directory."""
        if not DATA_DIR.exists():
            return []
        return sorted([p.name for p in DATA_DIR.glob("*.dta")])

    @classmethod
    def read_dta(
        cls,
        filename: str,
        limit: Optional[int] = None,
    ) -> "pd.DataFrame":
        """Read a .dta file (or up to `limit` rows) into a pandas DataFrame."""
        pd = _import_pandas()
        file_path = cls.resolve_safe_path(filename)
        if not file_path.exists():
            raise FileNotFoundError(f"Stata file not found: {filename}")
        try:
            if limit is not None and limit > 0:
                reader = pd.read_stata(
                    file_path,
                    convert_categoricals=False,
                    chunksize=limit,
                )
                with reader:  # type: ignore[attr-defined]
                    return next(reader)  # type: ignore[arg-type]
            result = pd.read_stata(file_path, convert_categoricals=False)
            assert isinstance(result, pd.DataFrame)
            return result
        except StopIteration:
            return pd.DataFrame()
        except Exception as exc:
            raise ValueError(f"Failed to read Stata file {filename}: {exc}") from exc

    @classmethod
    def get_file_info(cls, filename: str) -> Dict[str, Any]:
        """Return metadata about a .dta file without loading the full table."""
        file_path = cls.resolve_safe_path(filename)
        if not file_path.exists():
            raise FileNotFoundError(f"Stata file not found: {filename}")

        value_labels: Dict[Any, Dict[Any, str]] = {}
        variable_labels: Dict[str, Optional[str]] = {}

        try:
            import pyreadstat  # type: ignore

            _, meta = pyreadstat.read_dta(str(file_path), metadataonly=True)
            variable_names = list(meta.column_names)
            observation_count = int(meta.number_rows or 0)
            col_labels = getattr(meta, "column_names_to_labels", {}) or {}
            variable_labels = {
                col: col_labels.get(col) for col in variable_names
            }
            value_labels = getattr(meta, "value_labels", {}) or {}
            read_types = getattr(meta, "readstat_variable_types", {}) or {}
            data_types = {
                col: str(read_types.get(col, "unknown")) for col in variable_names
            }
        except Exception:
            df = cls.read_dta(filename)
            variable_names = list(df.columns)
            observation_count = len(df)
            data_types = {col: str(df[col].dtype) for col in variable_names}

        return {
            "filename": filename,
            "file_size_bytes": file_path.stat().st_size,
            "variable_count": len(variable_names),
            "observation_count": observation_count,
            "variable_names": variable_names,
            "value_labels": value_labels,
            "variable_labels": variable_labels,
            "data_types": data_types,
        }

    @classmethod
    def preview_dta(
        cls, filename: str, limit: int = 10
    ) -> Dict[str, Any]:
        """Return a preview (first N rows) of a .dta file."""
        pd = _import_pandas()
        info = cls.get_file_info(filename)
        preview_df = cls.read_dta(filename, limit=limit).head(limit)
        preview_records = preview_df.to_dict(orient="records")

        clean_preview = []
        for record in preview_records:
            clean_record: Dict[str, Any] = {}
            for key, value in record.items():
                if pd.isna(value):
                    clean_record[key] = None
                elif isinstance(value, float) and not math.isfinite(value):
                    clean_record[key] = None
                elif isinstance(value, pd.Timestamp):
                    clean_record[key] = value.isoformat()
                else:
                    clean_record[key] = value
            clean_preview.append(clean_record)

        return {
            "filename": filename,
            "columns": list(preview_df.columns),
            "row_count": info["observation_count"],
            "preview": clean_preview,
        }
