# The human-readable tag is provenance only; the digest is the immutable base.
FROM ghcr.io/osgeo/gdal:ubuntu-small-3.13.1@sha256:836d1646ff9ab30d7db947c7b9690de55f34c2fd7cc5af6086a0854ccb378f59

LABEL org.opencontainers.image.title="projectionfinder-gdal-raster" \
      org.opencontainers.image.description="PF-600 bounded raster inspection proof image" \
      org.opencontainers.image.version="pf600-gdal-3.13.1" \
      org.opencontainers.image.source="https://github.com/OSGeo/gdal"

RUN groupadd --gid 65532 pf600 \
 && useradd --uid 65532 --gid 65532 --create-home --shell /usr/sbin/nologin pf600 \
 && install -d --owner=65532 --group=65532 --mode=0750 /work /tmp

COPY --chmod=0555 pf600-gdal /opt/pf600/bin/pf600-gdal
COPY --chmod=0555 pf600-admit.py /opt/pf600/bin/pf600-admit

ENV CPL_TMPDIR=/tmp \
    GDAL_DISABLE_READDIR_ON_OPEN=EMPTY_DIR \
    PROJ_NETWORK=OFF \
    PF600_DRIVER_ALLOWLIST=GTiff

USER 65532:65532
WORKDIR /work
ENTRYPOINT ["/opt/pf600/bin/pf600-gdal"]
