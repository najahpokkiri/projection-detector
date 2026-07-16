FROM ghcr.io/osgeo/gdal:ubuntu-small-3.13.1@sha256:836d1646ff9ab30d7db947c7b9690de55f34c2fd7cc5af6086a0854ccb378f59
LABEL org.opencontainers.image.title="ProjectionFinder conversion"

USER root
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 time=1.9-0.4 \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --chmod=0555 server.py /app/server.py
RUN mkdir -p /work && chmod 0700 /work && chown 65532:65532 /work
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["python3", "/app/server.py"]
