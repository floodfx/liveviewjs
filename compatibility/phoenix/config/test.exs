import Config

# We don't run a server during test. If one is required,
# you can enable the server option below.
config :liveview_oracle, LiveViewOracleWeb.Endpoint,
  http: [ip: {127, 0, 0, 1}, port: 4002],
  secret_key_base: "1pjpfuW0UAcQAf8JEaLBCIcmK73yEF4rc6Rn5XMXQtyIza2oTAZ9ovrXkfoXzbkX",
  server: false,
  cache_static_manifest_latest: %{
    "assets/js/app.js" => "assets/js/app.js",
    "assets/oracle-track.css" => "assets/oracle-track-v2.css"
  }

# Print only warnings and errors during test
config :logger, level: :warning

# Initialize plugs at runtime for faster test compilation
config :phoenix, :plug_init_mode, :runtime

# Enable helpful, but potentially expensive runtime checks
config :phoenix_live_view,
  enable_expensive_runtime_checks: true
