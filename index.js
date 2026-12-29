import express from 'express';
import cors from 'cors';
import admin from 'firebase-admin';

const app = express();
app.use(cors());
app.use(express.json());

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

const db = admin.firestore();

const API_KEY = process.env.PUSH_API_KEY;

app.post('/send-help', async (req, res) => {
  try {
    if (req.headers['x-api-key'] !== API_KEY) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { requestId, authorUid, nickname } = req.body;

    const usersSnap = await db.collection('users').get();
    const tokens = [];
    usersSnap.forEach((doc) => {
      const data = doc.data();
      if (doc.id !== authorUid && data.fcmToken) {
        tokens.push(data.fcmToken);
      }
    });

    if (tokens.length === 0) {
      return res.json({ sent: 0, message: 'No tokens' });
    }

    const message = {
      notification: {
        title: 'Нужна помощь!',
        body: `${nickname} просит помощи в клане`,
      },
      data: {
        type: 'help_request',
        requestId,
        uid: authorUid,
      },
      tokens,
    };

    const response = await admin.messaging().sendEachForMulticast(message);
    res.json({
      sent: response.successCount,
      failed: response.failureCount,
    });
  } catch (e) {
    console.error('Error:', e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/notify-author', async (req, res) => {
  try {
    if (req.headers['x-api-key'] !== API_KEY) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { authorUid, helperNickname } = req.body;

    const userDoc = await db.collection('users').doc(authorUid).get();
    if (!userDoc.exists) {
      return res.status(404).json({ error: 'Author not found' });
    }

    const token = userDoc.data().fcmToken;
    if (!token) {
      return res.json({ sent: 0, message: 'No token for author' });
    }

    const message = {
      notification: {
        title: 'Вам откликнулись!',
        body: `${helperNickname} готов помочь`,
      },
      data: {
        type: 'help_response',
        authorUid,
      },
      token,
    };

    await admin.messaging().send(message);
    res.json({ sent: 1 });
  } catch (e) {
    console.error('Error:', e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/', (req, res) => res.send('Black Pearl Push Service is running'));

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Server on port ${port}`));
