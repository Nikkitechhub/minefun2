const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static("public"));

const WORLD_SIZE = 16;
const world = new Map();   // "x,y,z" -> type
const players = new Map(); // socketId -> { x, y, z, yaw, color }

const keyOf = (x, y, z) => `${x},${y},${z}`;

function generateWorld() {
  world.clear();
  const half = WORLD_SIZE / 2;
  for (let x = -half; x < half; x++) {
    for (let z = -half; z < half; z++) {
      const h = Math.floor(Math.sin(x * 0.35) * 1.5 + Math.cos(z * 0.35) * 1.5);
      for (let y = -2; y <= h; y++) {
        const type = y === h ? 0 : y > h - 2 ? 1 : 2;
        world.set(keyOf(x, y, z), type);
      }
    }
  }
}

generateWorld();

function randomColor() {
  const palette = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#06b6d4", "#a855f7", "#ec4899"];
  return palette[Math.floor(Math.random() * palette.length)];
}

io.on("connection", (socket) => {
  const player = { x: 0, y: 5, z: 10, yaw: 0, color: randomColor() };
  players.set(socket.id, player);

  // Send current world and existing players to the newly joined client
  const blocks = [];
  world.forEach((type, k) => {
    const [x, y, z] = k.split(",").map(Number);
    blocks.push([x, y, z, type]);
  });

  socket.emit("init", {
    id: socket.id,
    blocks,
    players: Array.from(players.entries()).map(([id, p]) => ({ id, ...p })),
  });

  // Notify everyone else
  socket.broadcast.emit("playerJoined", { id: socket.id, ...player });

  socket.on("move", (data) => {
    const p = players.get(socket.id);
    if (!p) return;
    p.x = data.x;
    p.y = data.y;
    p.z = data.z;
    p.yaw = data.yaw;
    socket.broadcast.emit("playerMoved", { id: socket.id, ...p });
  });

  socket.on("placeBlock", ({ x, y, z, type }) => {
    const k = keyOf(x, y, z);
    if (world.has(k)) return;
    world.set(k, type);
    io.emit("blockPlaced", { x, y, z, type });
  });

  socket.on("breakBlock", ({ x, y, z }) => {
    const k = keyOf(x, y, z);
    if (!world.has(k)) return;
    world.delete(k);
    io.emit("blockBroken", { x, y, z });
  });

  socket.on("resetWorld", () => {
    generateWorld();
    const blocks = [];
    world.forEach((type, k) => {
      const [x, y, z] = k.split(",").map(Number);
      blocks.push([x, y, z, type]);
    });
    io.emit("worldReset", { blocks });
  });

  socket.on("disconnect", () => {
    players.delete(socket.id);
    io.emit("playerLeft", { id: socket.id });
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`MineFun multiplayer server running on http://localhost:${PORT}`);
});
