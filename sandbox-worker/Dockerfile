FROM agent-sandbox-sandbox:v3

# Use faster mirror for apt (China network)
RUN sed -i 's|http://archive.ubuntu.com|http://mirrors.aliyun.com|g' /etc/apt/sources.list

# Install s3fs-fuse (required by SDK mountBucket) and FUSE
RUN apt-get update && apt-get install -y --no-install-recommends \
    s3fs fuse \
    && rm -rf /var/lib/apt/lists/*

# Allow non-root users to use FUSE
RUN echo 'user_allow_other' >> /etc/fuse.conf

# Patch the exec handler to accept 'sessionId' field from 0.7.0 SDK
# (the original uses 'id' which doesn't match the SDK's field name)
COPY patches/exec.ts /container-server/handler/exec.ts

EXPOSE 3000
