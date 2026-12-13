FROM node:22-alpine

# Set working directory
WORKDIR /workspace

# Install dependencies
COPY package*.json /workspace/
RUN npm install

# Copy application files
COPY . /workspace/

# Expose Vite dev port
EXPOSE 3000

# Run in dev mode
CMD ["npm", "run", "dev"]
