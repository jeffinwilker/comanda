const port = process.env.COMANDA_PORT || "3020";

if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
  throw new Error("COMANDA_PORT deve ser uma porta entre 1 e 65535.");
}

module.exports = {
  apps: [
    {
      name: "comanda",
      cwd: __dirname,
      script: "./node_modules/next/dist/bin/next",
      interpreter: process.execPath,
      args: ["start", "--hostname", "127.0.0.1", "--port", port],
      instances: 1,
      exec_mode: "fork",
      watch: false,
      autorestart: true,
      restart_delay: 3000,
      min_uptime: "10s",
      max_restarts: 5,
      kill_timeout: 10000,
      time: true,
      env: {
        NODE_ENV: "production",
        PORT: port,
        TZ: "America/Sao_Paulo",
      },
    },
  ],
};
