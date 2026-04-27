# Câu Đối Quyết Chiến 🎮

Một trò chơi board game online đối kháng bằng các câu nói hài hước. Quản lý xu và đánh bài thông minh để giành chiến thắng.

## Chạy local

**Yêu cầu:** Node.js 18+

1. Cài dependencies:
   ```bash
   npm install
   ```

2. Tạo file `.env.local` từ `.env.example` và điền thông tin:
   ```bash
   cp .env.example .env.local
   ```

3. Chạy app:
   ```bash
   npm run dev
   ```

## Deploy lên Vercel

### Bước 1 — Firebase setup
- Vào [Firebase Console](https://console.firebase.google.com/) → Project Settings → lấy thông tin config
- Bật **Anonymous Authentication**: Authentication → Sign-in method → Anonymous
- Bật **Firestore Database** và chọn đúng database ID

### Bước 2 — Vercel setup
Thêm các environment variables sau vào Vercel (Settings → Environment Variables):

| Variable | Giá trị |
|---|---|
| `VITE_FIREBASE_API_KEY` | Firebase API Key |
| `VITE_FIREBASE_AUTH_DOMAIN` | `your-project.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | `your-project.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Sender ID |
| `VITE_FIREBASE_APP_ID` | App ID |
| `VITE_FIREBASE_DATABASE_ID` | Firestore Database ID |

### Bước 3 — Deploy
```bash
# Connect GitHub repo với Vercel
# Framework: Vite
# Build command: npm run build
# Output directory: dist
```

## Firestore Rules
Xem file `firestore.rules` để cấu hình bảo mật Firestore.
