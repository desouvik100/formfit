# Dockerfile for DocSahayak Backend with LibreOffice
# Optimized for Render.com, Railway.app, and Fly.io

FROM node:24-bookworm-slim

# Install LibreOffice and required dependencies
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
    poppler-utils tesseract-ocr tesseract-ocr-eng tesseract-ocr-ben tesseract-ocr-hin \
    libreoffice-writer \
    libreoffice-common \
    fonts-noto-core \
    fonts-dejavu \
    fonts-liberation \
    fonts-freefont-ttf \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# Verify LibreOffice installation
RUN libreoffice --version && \
    echo "LibreOffice installed successfully"

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install production dependencies
RUN npm ci --omit=dev --ignore-scripts

# Copy application code
COPY src ./src
COPY website ./website

# Create temporary directories for document conversion
RUN mkdir -p temp/uploads temp/outputs && \
    chown -R node:node temp
USER node

# Expose port (Render and Railway will override this)
EXPOSE 3005

# Health check for container orchestration
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD node -e "require('http').get('http://localhost:' + (process.env.PORT || 3005) + '/api/v1/health', (r) => { process.exit(r.statusCode === 200 ? 0 : 1); })"

# Start the application
CMD ["node", "src/server.js"]
