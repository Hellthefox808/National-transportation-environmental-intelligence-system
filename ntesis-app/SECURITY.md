# NTEIS Security Policy

## Supported Versions

| Version | Supported          |
| ------- | ------------------ |
| 0.1.x   | :white_check_mark: |

## Reporting a Vulnerability

Security vulnerabilities should be reported privately to the NTEIS security team. Do not disclose security issues publicly until they have been addressed.

### Reporting Process

1. Email the security team with details of the vulnerability
2. Include steps to reproduce, impact assessment, and affected components
3. Allow reasonable time for investigation and remediation
4. Coordinate public disclosure timing

## Security Scope

### In Scope
- NTEIS backend services and APIs
- NTEIS frontend applications
- NTEIS data pipelines and storage
- NTEIS container images and infrastructure

### Out of Scope
- Third-party services and their vulnerabilities
- Government infrastructure hosting NTEIS
- User devices and networks

## Security Controls

NTEIS implements:
- Secure authentication and authorization (OAuth2 + JWT, RBAC/ABAC)
- TLS encryption in transit
- Encryption at rest
- Secrets management (no credentials in code)
- Input validation and sanitization
- SQL injection, XSS, CSRF, SSRF protection
- Rate limiting and abuse controls
- Audit logging for sensitive operations
- Dependency and container vulnerability scanning

## Data Protection

NTEIS is designed with privacy-by-design principles:
- Purpose limitation and data minimisation
- Pseudonymisation and aggregation
- Role-based access control
- Synthetic data in prototype (no real citizen data)
- DPDP Act 2023 compliance considerations

## Responsible Disclosure

We follow responsible disclosure practices and will:
- Acknowledge receipt of vulnerability reports
- Provide regular status updates
- Credit reporters (with permission)
- Coordinate disclosure timing
