# Still frontend

React and Tailwind client for the chat backend.

## Run locally

1. Start the backend on port `5000`.
2. Copy `.env.example` to `.env` if the API is not at `http://localhost:5000` and set `VITE_API_URL`.
3. Run `npm install` and `npm run dev` from this folder. Vite uses port `5173`, matching the backend's default client origin.

## Backend integration

The backend creates the required PostgreSQL `users` and `messages` tables when it starts.
On Render, configure `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, and `CLIENT_URL` on the
backend service. Set the frontend's `VITE_API_URL` to the backend's public URL and
`CLIENT_URL` to the frontend's deployed origin.

- Account creation and sign-in use `POST /api/auth/register` and `POST /api/auth/login`.
- Contact names resolve through authenticated `GET /api/users/:userId`, which returns only the user's ID and username.
- The JWT returned by login is sent as a bearer token for profile and message-history requests, and in the Socket.IO `auth.token` handshake.
- Conversation history uses `GET /api/messages/:userId`, including each sender's username; sending, receiving, online presence, and typing use the existing Socket.IO events. Live and offline-delivered messages include `sender_username`.
- The backend does not expose a full user or conversation directory. Contacts are stored in this browser and added with the other account's UUID. Message content and history remain on the backend.
- Registration returns a user but no JWT, so the UI asks the user to sign in after account creation.

The session token is kept in `sessionStorage`; saved contact names and UUIDs are kept in this browser's `localStorage`.
