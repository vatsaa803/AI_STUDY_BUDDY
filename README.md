# AI_STUDY_BUDDY
AI powered virtual group study platforn
 AI Study Buddy

AI Study Buddy is a full-stack virtual study platform that combines real-time collaboration with AI-powered learning support. It includes a browser client, an Express + Socket.IO backend, and optional integrations for Groq and Firebase.

## Features

- **AI chat helper** for study questions (`/api/ai`)
- **Text summarization** endpoint (`/api/summarize`)
- **YouTube lecture pack generation** with transcript support (`/api/youtube-lecture-pack`)
- **PDF upload + extraction flow** (`/api/upload`, `/api/uploads`)
- **JWT-based authentication** (`/api/register`, `/api/login`, `/api/profile`)
- **Adaptive learning utilities**:
  - Learning memory & style
  - Quiz result tracking
  - Adaptive quiz and study recommendation endpoints
  - Group insights and knowledge-base search
- **Real-time rooms/chat** through Socket.IO

## Tech Stack

- **Frontend:** HTML, CSS, vanilla JavaScript
- **Backend:** Node.js, Express, Socket.IO
- **AI/LLM:** Groq SDK (with local fallback behavior)
- **Auth/Security:** JWT, bcryptjs
- **Data/Storage:** Firebase Admin (Firestore), local file uploads (Multer)

## Project Structure

```text
AI_STUDY_BUDDY/
├── client/                 # Frontend assets (index.html, JS, CSS)
├── server/
│   ├── server.js           # Main API + Socket.IO server
│   ├── firebase.js         # Firestore initialization + user lookup helper
│   └── firebaseConfig.js   # Alternate Firebase initialization module
├── firebaseServiceAccount.json
├── package.json
└── README.md
```

## Prerequisites

- Node.js 18+
- npm 9+
- (Optional but recommended) Groq API key
- (Optional depending on your feature usage) Firebase service account file

## Environment Variables

Create a `.env` file in the project root:

```bash
PORT=3000
GROQ_API_KEY=your_groq_api_key
JWT_SECRET=your_jwt_secret
NINJA_API_KEY=optional_api_key
YT_TRANSCRIPT_PROXY_URL=optional_proxy
YT_TRANSCRIPT_PROXY_URLS=optional_comma_separated_proxies
```

> If `GROQ_API_KEY` is missing, some AI behavior can fall back to local canned responses.

## Installation

```bash
npm install
```

## Running the App

```bash
npm start
```

By default, the backend runs at:

- `http://localhost:3000`

The server serves the `client/` app as static files.

## Key API Endpoints

### Public

- `POST /api/register`
- `POST /api/login`
- `POST /api/ai`
- `POST /api/summarize`
- `POST /api/youtube-lecture-pack`
- `POST /api/upload`
- `GET /api/uploads`

### Protected (JWT required)

- `GET /api/profile`
- `POST /api/profile`
- `GET /api/learning-memory`
- `POST /api/learning-memory`
- `POST /api/learning-style`
- `POST /api/quiz-result`
- `GET /api/adaptive-quiz`
- `GET /api/study-recommendation`
- `POST /api/group-insights`
- `GET /api/group-insights/:room`
- `GET /api/knowledge-base/search`

## Notes

- Uploaded files are stored in `uploads/` (created automatically at runtime).
- A `firebaseServiceAccount.json` file is expected at the project root by Firebase modules.
- There are two server entry files in the repo (`server.js` and `server/server.js`); `npm start` uses `server/server.js`.

## Future Improvements

- Add automated tests (unit + integration)
- Add API documentation (OpenAPI/Swagger)
- Improve secret management for production deployment
- Add Docker support for easy environment setup

## License

This project currently has no explicit license file. Add a `LICENSE` file before public distribution.
