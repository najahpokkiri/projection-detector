# Same immutable GDAL base digest used by PF-100. This POC adds only a narrow
# HTTP adapter because PF-100's CLI entrypoint deliberately has no listener.
FROM ghcr.io/osgeo/gdal:ubuntu-small-3.13.1@sha256:836d1646ff9ab30d7db947c7b9690de55f34c2fd7cc5af6086a0854ccb378f59

RUN groupadd --gid 65532 pf101 \
 && useradd --uid 65532 --gid 65532 --create-home --shell /usr/sbin/nologin pf101 \
 && install -d --owner=65532 --group=65532 --mode=0750 /work /tmp

COPY --chown=65532:65532 --chmod=0555 pf101-gdal-http.py /opt/pf101/pf101-gdal-http.py

ENV CPL_TMPDIR=/tmp \
    GDAL_DISABLE_READDIR_ON_OPEN=EMPTY_DIR \
    PROJ_NETWORK=OFF

USER 65532:65532
WORKDIR /work
EXPOSE 8080
ENTRYPOINT ["python3", "/opt/pf101/pf101-gdal-http.py"]
