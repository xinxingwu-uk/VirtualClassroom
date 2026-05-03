const express = require("express");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  maxHttpBufferSize: 80 * 1024 * 1024
});

app.use(express.static("public"));

let users = {};
let seats = {};
let screenContent = null;
let instructorId = null;

app.get("/api/screen-files", function(req, res) {
  const folderPath = path.join(__dirname, "public", "screen_files");

  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath, { recursive: true });
  }

  const allowed = [
    ".png", ".jpg", ".jpeg", ".gif", ".webp",
    ".mp4", ".webm",
    ".pdf",
    ".html", ".htm"
  ];

  const files = fs.readdirSync(folderPath)
    .filter(function(file) {
      return allowed.includes(path.extname(file).toLowerCase());
    })
    .sort(function(a, b) {
      const matchA = a.match(/\d+/);
      const matchB = b.match(/\d+/);

      const numA = matchA ? parseInt(matchA[0]) : 999999;
      const numB = matchB ? parseInt(matchB[0]) : 999999;

      return numA - numB;
    })
    .map(function(file) {
      const ext = path.extname(file).toLowerCase();

      let type = "image";

      if (ext === ".mp4" || ext === ".webm") {
        type = "video";
      }

      if (ext === ".pdf") {
        type = "pdf";
      }

      if (ext === ".html" || ext === ".htm") {
        type = "reveal";
      }

      return {
        name: file,
        type: type,
        url: "/screen_files/" + file
      };
    });

  res.json(files);
});

io.on("connection", function(socket) {
  users[socket.id] = {
    id: socket.id,
    name: "Student-" + socket.id.substring(0, 4),
    x: 0,
    y: 1,
    z: 8,
    color: Math.floor(Math.random() * 0xffffff),
    seatId: null,
    isInstructor: false
  };

  socket.emit("init", {
    id: socket.id,
    users: users,
    seats: seats,
    screenContent: screenContent,
    instructorId: instructorId
  });

  socket.broadcast.emit("userJoined", users[socket.id]);

  socket.on("changeName", function(name) {
    if (!users[socket.id]) return;
    users[socket.id].name = name;
    io.emit("nameChanged", users[socket.id]);
  });

  socket.on("updateUser", function(data) {
    if (!users[socket.id]) return;

    users[socket.id].x = data.x;
    users[socket.id].y = data.y;
    users[socket.id].z = data.z;

    socket.broadcast.emit("userUpdated", users[socket.id]);
  });

  socket.on("sit", function(data) {
    if (!users[socket.id]) return;

    const seatId = data.seatId;

    if (seats[seatId] && seats[seatId] !== socket.id) {
      socket.emit("seatTaken");
      return;
    }

    if (users[socket.id].seatId) {
      delete seats[users[socket.id].seatId];
    }

    seats[seatId] = socket.id;

    users[socket.id].seatId = seatId;
    users[socket.id].x = data.x;
    users[socket.id].y = data.y;
    users[socket.id].z = data.z;

    io.emit("seatUpdated", {
      seats: seats,
      users: users
    });
  });

  socket.on("standUp", function() {
    if (!users[socket.id]) return;

    if (users[socket.id].seatId) {
      delete seats[users[socket.id].seatId];
      users[socket.id].seatId = null;
    }

    io.emit("seatUpdated", {
      seats: seats,
      users: users
    });
  });

  socket.on("becomeInstructor", function(password) {
    if (!users[socket.id]) return;

    if (password === "teacher123") {
      instructorId = socket.id;
      users[socket.id].isInstructor = true;

      io.emit("instructorUpdated", {
        instructorId: instructorId,
        users: users
      });
    } else {
      socket.emit("wrongPassword");
    }
  });

  socket.on("screenContent", function(content) {
    if (socket.id !== instructorId) {
      socket.emit("notInstructor");
      return;
    }

    screenContent = content;
    io.emit("screenContent", screenContent);
  });

  socket.on("chat", function(message) {
    if (!users[socket.id]) return;

    io.emit("chat", {
      name: users[socket.id].name,
      message: message
    });
  });

  socket.on("disconnect", function() {
    if (users[socket.id] && users[socket.id].seatId) {
      delete seats[users[socket.id].seatId];
    }

    if (instructorId === socket.id) {
      instructorId = null;
    }

    delete users[socket.id];

    io.emit("userLeft", {
      id: socket.id,
      users: users,
      seats: seats,
      instructorId: instructorId
    });
  });
});

server.listen(3000, function() {
  console.log("3D Classroom running at http://localhost:3000");
});