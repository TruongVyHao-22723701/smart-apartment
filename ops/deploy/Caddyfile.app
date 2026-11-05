# App container (DEP-01): plain HTTP inside the Docker network. TLS ends at the edge proxy
# (ops/deploy/edge), which sits behind Cloudflare. SPA and /api share one origin, so the approved
# cookie model (__Host-, SameSite=Lax, CSRF + Origin check) needs no CORS.
{
	admin off
	auto_https off
	servers {
		# Only the edge proxy on the private Docker network may set X-Forwarded-*.
		trusted_proxies static private_ranges
	}
}

:8080 {
	encode zstd gzip

	header {
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options nosniff
		Referrer-Policy strict-origin-when-cross-origin
		-Server
	}

	@api path /api /api/*
	handle @api {
		header Cache-Control no-store
		reverse_proxy api:3000
	}

	# A file request must never fall through to the SPA or become a public static file.
	handle /files/* {
		respond 404
	}

	# Hashed build assets can be cached for long; index.html and the service worker must not be.
	@assets path /assets/*
	handle @assets {
		root * /srv
		header Cache-Control "public, max-age=31536000, immutable"
		file_server
	}

	handle {
		root * /srv
		try_files {path} /index.html
		header Cache-Control no-cache
		file_server
	}
}
