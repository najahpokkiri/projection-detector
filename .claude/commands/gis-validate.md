---
description: Validate GIS transformations with Python reference
allowed-tools: Bash(python *), Bash(npm run test:*)
---

# GIS Validation

Validate coordinate transformations against Python/pyproj reference:

```bash
# Activate Python environment
source .venv/bin/activate

# Run validation script
python scripts/validate_transforms.py
```

This compares proj4js results with pyproj (PROJ library) to ensure accuracy.
