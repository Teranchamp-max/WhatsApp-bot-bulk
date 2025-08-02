const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const { Boom } = require('@hapi/boom');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(cors());
app.use(express.json());
app.get('/', (req, res) => {
  res.send("✅ Baileys WhatsApp Bot with QR is live");
});

const startSock = async (socket) => {
  const { state, saveCreds } = await useMultiFileAuthState('auth');

  const sock = makeWASocket({
    auth: state,
    printQRInTerminal: false,
  });

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      socket.emit('qr', qr);
    }

    if (connection === 'close') {
      const shouldReconnect = (lastDisconnect?.error instanceof Boom)
        ? lastDisconnect.error.output.statusCode !== DisconnectReason.loggedOut
        : true;
      console.log("Connection closed. Reconnecting:", shouldReconnect);
      if (shouldReconnect) startSock(socket);
    } else if (connection === 'open') {
      console.log("✅ Connected to WhatsApp");
      socket.emit('connected', 'WhatsApp is connected!');
    }
  });

  sock.ev.on('creds.update', saveCreds);

  socket.on('start-bot', async ({ groupName, messages }) => {
    try {
      const groups = await sock.groupFetchAllParticipating();
      const targetGroup = Object.values(groups).find(g => g.subject === groupName);
      if (!targetGroup) {
        socket.emit('bot-progress', '❌ Group not found.');
        return;
      }

      const groupMetadata = await sock.groupMetadata(targetGroup.id);
      const participants = groupMetadata.participants.map(p => p.id).filter(id => !id.endsWith('@g.us'));

      for (let i = 0; i < participants.length; i++) {
        const id = participants[i];
        const message = messages[i % messages.length];
        await sock.sendMessage(id, { text: message });
        socket.emit('bot-progress', `✅ Sent to ${id}`);
      }

      socket.emit('bot-progress', '🎉 All messages sent!');
    } catch (err) {
      console.error(err);
      socket.emit('bot-progress', '❌ Error sending messages.');
    }
  });
};

io.on('connection', (socket) => {
  console.log('🟢 Frontend connected:', socket.id);
  startSock(socket);
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});
