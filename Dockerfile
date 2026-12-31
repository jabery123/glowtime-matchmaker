# Build the TanStack Start application with the lockfile-pinned Bun dependencies.
FROM oven/bun:1 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ARG VITE_SALONOS_FEATURES=
ENV VITE_SUPABASE_URL=${VITE_SUPABASE_URL}
ENV VITE_SUPABASE_PUBLISHABLE_KEY=${VITE_SUPABASE_PUBLISHABLE_KEY}
ENV VITE_SALONOS_FEATURES=${VITE_SALONOS_FEATURES}
# Fail the image build instead of shipping a browser bundle with a missing/truncated API key.
RUN test -n "$VITE_SUPABASE_URL" \
  && test -n "$VITE_SUPABASE_PUBLISHABLE_KEY" \
  && test "${#VITE_SUPABASE_PUBLISHABLE_KEY}" -ge 40 \
  && case "$VITE_SUPABASE_PUBLISHABLE_KEY" in sb_publishable_*|eyJ*) ;; *) exit 1 ;; esac
RUN bun run build

# Run Nitro's standalone Node server; no Bun or source code is needed at runtime.
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
COPY --from=build /app/.output ./.output
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
