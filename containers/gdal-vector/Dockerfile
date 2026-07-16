# The tag is retained only as human-readable provenance. The digest is the pin.
FROM ghcr.io/osgeo/gdal:ubuntu-small-3.13.1@sha256:836d1646ff9ab30d7db947c7b9690de55f34c2fd7cc5af6086a0854ccb378f59

LABEL org.opencontainers.image.title="projectionfinder-gdal-vector" \
      org.opencontainers.image.description="PF-100 bounded native vector GDAL proof image" \
      org.opencontainers.image.version="pf100-gdal-3.13.1" \
      org.opencontainers.image.source="https://github.com/OSGeo/gdal"

# A fixed unprivileged identity makes the image safe to run with a read-only root.
RUN groupadd --gid 65532 pf100 \
 && useradd --uid 65532 --gid 65532 --create-home --shell /usr/sbin/nologin pf100 \
 && install -d --owner=65532 --group=65532 --mode=0750 /work /tmp

COPY --chmod=0555 pf100-gdal /opt/pf100/bin/pf100-gdal

ENV CPL_TMPDIR=/tmp \
    GDAL_DISABLE_READDIR_ON_OPEN=EMPTY_DIR \
    PROJ_NETWORK=OFF

USER 65532:65532
WORKDIR /work
ENTRYPOINT ["/opt/pf100/bin/pf100-gdal"]
