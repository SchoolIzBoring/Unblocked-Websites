import http from "node:http";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";

const wispServer = http.createServer((_request, response) => {
  response.writeHead(404);
  response.end("Not found");
});

wispServer.on("upgrade", (request, socket, head) => {
  wisp.routeRequest(request, socket, head);
});

wispServer.listen(8081, "127.0.0.1", () => {
  console.log("Wisp transport listening on 127.0.0.1:8081");
});
