const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const apiRouter = require('./server/api');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Expose API setup routes
app.use('/api', apiRouter);

// Expose configuration endpoint for frontend client initialization
app.get('/api/config', (req, res) => {
  const configPath = path.join(__dirname, 'config.json');
  if (fs.existsSync(configPath)) {
    try {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      return res.json({
        configured: true,
        supabaseUrl: config.supabaseUrl,
        supabaseAnonKey: config.supabaseAnonKey,
      });
    } catch (e) {
      return res.json({ configured: false, error: 'Failed to read config file.' });
    }
  }
  return res.json({ configured: false });
});

// Serve frontend assets in production mode
const distPath = path.join(__dirname, 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*', (req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
} else {
  // If Vite server is not compiled, show dev tip
  app.get('/', (req, res) => {
    res.send('API Server running. Start the Vite frontend dev server using "npm run dev".');
  });
}

app.listen(PORT, () => {
  console.log(`Express API Server listening on port ${PORT}`);
});
