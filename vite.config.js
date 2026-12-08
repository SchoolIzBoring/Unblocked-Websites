import { controllerPath } from "@mercuryworkshop/scramjet-controller/path";
import { scramjetPath } from "@mercuryworkshop/scramjet/path";
import { viteStaticCopy } from "vite-plugin-static-copy";

export default {
  plugins: [
    {
      name: "browser-cross-origin-isolation",
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          if (request.url?.split("?")[0] === "/browser.html") {
            response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
            response.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
          }
          next();
        });
      },
    },
    viteStaticCopy({
      targets: [
        { src: `${scramjetPath}/*`, dest: "scramjet" },
        { src: `${controllerPath}/*`, dest: "controller" },
      ],
    }),
  ],
  server: {
    host: "0.0.0.0",
    port: 8080,
    strictPort: true,
    proxy: {
      "/wisp": {
        target: "ws://127.0.0.1:8081",
        ws: true,
      },
    },
  },
  build: {
    rollupOptions: {
      input: ["index.html", "browser.html", "proxies.html"],
    },
  },
};
