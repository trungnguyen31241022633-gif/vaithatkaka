/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  doc, 
  setDoc, 
  onSnapshot, 
  updateDoc, 
  arrayUnion, 
  getDoc
} from 'firebase/firestore';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Users, 
  LogOut, 
  Plus, 
  Play, 
  Coins, 
  MessageSquare,
  Trophy,
  AlertCircle,
  Copy,
  Check,
  Star,
  Zap,
  Clock
} from 'lucide-react';
import { auth, db } from '@/firebase';
import { signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { SENTENCES, SITUATIONS } from '@/constants';
import { GameRoom, Player, Sentence, GameStatus } from '@/types';
import { cn } from '@/lib/utils';

interface LocalUser {
  uid: string;
  displayName: string;
}

export default function App() {
  const [localUser, setLocalUser] = useState<LocalUser | null>(null);
  const [userNameInput, setUserNameInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [room, setRoom] = useState<GameRoom | null>(null);
  const [roomCode, setRoomCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  useEffect(() => {
    // Timeout to prevent getting stuck in "Initializing"
    const timeout = setTimeout(() => {
      if (isAuthLoading) {
        setIsAuthLoading(false);
        setLoading(false);
      }
    }, 5000);

    const unsub = onAuthStateChanged(auth, (user) => {
      clearTimeout(timeout);
      setIsAuthLoading(false);
      if (user) {
        const savedName = localStorage.getItem('duel_name');
        if (savedName) {
          setLocalUser({ uid: user.uid, displayName: savedName });
        }
      } else {
        // Only try to sign in anonymously if not already signed in
        signInAnonymously(auth).catch(err => {
          console.error("Auth error:", err);
          // Don't set error here yet, wait for user interaction to show it
        });
      }
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const saveUser = async () => {
    if (!userNameInput.trim()) return;
    const name = userNameInput.trim();
    localStorage.setItem('duel_name', name);
    
    if (auth.currentUser) {
      setLocalUser({ uid: auth.currentUser.uid, displayName: name });
    } else {
      setIsAuthLoading(true);
      try {
        const cred = await signInAnonymously(auth);
        setLocalUser({ uid: cred.user.uid, displayName: name });
      } catch (err: any) {
        console.error("Manual auth error:", err);
        // Fallback to random ID if Firebase Auth is explicitly failing/not enabled
        // This is a last resort to let the user play.
        const fallbackUid = 'anon_' + Math.random().toString(36).substring(2, 9);
        setLocalUser({ uid: fallbackUid, displayName: name });
        setError("Lưu ý: Đang chạy ở chế độ khách do lỗi kết nối máy chủ.");
      } finally {
        setIsAuthLoading(false);
      }
    }
  };

  const joinOrCreateRoom = async (code: string) => {
    if (!code || !localUser) return;
    setError(null);
    try {
      const roomRef = doc(db, 'rooms', code);
      const roomSnap = await getDoc(roomRef);

      if (roomSnap.exists()) {
        const data = roomSnap.data() as GameRoom;
        if (data.status !== 'waiting' && !data.players.find(p => p.id === localUser.uid)) {
          setError("Phòng đã bắt đầu!");
          return;
        }
        joinRoom(code);
      } else {
        const newRoom: GameRoom = {
          id: code,
          code,
          status: 'waiting',
          players: [{
            id: localUser.uid,
            name: localUser.displayName,
            coins: 20,
            hand: [],
            sentencesCount: 0,
            score: 0
          }],
          playerIds: [localUser.uid],
          roundCount: 0,
          createdAt: Date.now(),
          logs: [`${localUser.displayName} đã tạo phòng mã ${code}.`]
        };
        await setDoc(roomRef, newRoom);
        joinRoom(code);
      }
    } catch (err: any) {
      setError("Lỗi: " + err.message);
    }
  };

  const joinRoom = (code: string) => {
    const unsub = onSnapshot(doc(db, 'rooms', code), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as GameRoom;
        setRoom(data);
        setError(null);

        if (localUser && data.status === 'waiting' && data.players.length < 5 && !data.players.find(p => p.id === localUser.uid)) {
          const newPlayer: Player = {
            id: localUser.uid,
            name: localUser.displayName,
            coins: 20,
            hand: [],
            sentencesCount: 0,
            score: 0
          };
          updateDoc(doc(db, 'rooms', code), {
            players: arrayUnion(newPlayer),
            playerIds: arrayUnion(localUser.uid),
            logs: arrayUnion(`${localUser.displayName} đã tham gia phòng.`)
          });
        }
      }
    });
    return () => unsub();
  };

  const startGame = async () => {
    if (!room || !localUser) return;
    if (room.players.length < 2) {
      setError("Cần ít nhất 2 người để chơi.");
      return;
    }

    const shuffledPool = [...SENTENCES].sort(() => 0.5 - Math.random());
    let cardPointer = 0;

    const updatedPlayers = room.players.map(p => {
      const hand = shuffledPool.slice(cardPointer, cardPointer + 10);
      cardPointer += 10;
      return { ...p, hand, sentencesCount: hand.length, score: 0 };
    });

    const randomSituation = SITUATIONS[Math.floor(Math.random() * SITUATIONS.length)];

    await updateDoc(doc(db, 'rooms', room.id), {
      status: 'choosing',
      players: updatedPlayers,
      roundCount: 1,
      currentSituation: randomSituation,
      logs: arrayUnion("Trò chơi bắt đầu!"),
      winnerId: null
    });
  };

  const submitResponse = async (sentenceIndex: number) => {
    if (!room || !localUser || room.status !== 'choosing') return;
    const player = room.players.find(p => p.id === localUser.uid);
    if (!player || player.currentSubmission) return;

    const sentence = player.hand[sentenceIndex];
    const newHand = player.hand.filter((_, i) => i !== sentenceIndex);
    
    const updatedPlayers = room.players.map(p => 
      p.id === localUser.uid 
        ? { ...p, hand: newHand, sentencesCount: newHand.length, currentSubmission: sentence } 
        : p
    );

    const allSubmitted = updatedPlayers.every(p => !!p.currentSubmission);

    if (allSubmitted) {
      // Calculate scores and check for winner
      const scoredPlayers = updatedPlayers.map(p => ({
        ...p,
        score: p.score + (p.currentSubmission?.points || 0)
      }));

      const overallWinner = scoredPlayers.find(p => p.score >= 10);
      
      await updateDoc(doc(db, 'rooms', room.id), {
        players: scoredPlayers,
        status: overallWinner ? 'ended' : 'results',
        winnerId: overallWinner?.id || null,
        logs: arrayUnion(`Các câu trả lời đã được lộ diện!`)
      });
    } else {
      await updateDoc(doc(db, 'rooms', room.id), {
        players: updatedPlayers,
        status: 'choosing',
        logs: arrayUnion(`${localUser.displayName} đã chọn câu trả lời.`)
      });
    }
  };

  const nextRound = async () => {
    if (!room || !localUser || room.status !== 'results') return;
    if (room.players[0].id !== localUser.uid) return;

    const randomSituation = SITUATIONS[Math.floor(Math.random() * SITUATIONS.length)];

    await updateDoc(doc(db, 'rooms', room.id), {
      status: 'choosing',
      roundCount: room.roundCount + 1,
      currentSituation: randomSituation,
      players: room.players.map(p => ({ ...p, currentSubmission: null })),
      logs: arrayUnion(`--- VÒNG ${room.roundCount + 1} ---`)
    });
  };

  const resetGame = async () => {
    if (!room || !localUser) return;
    if (room.players[0].id !== localUser.uid) return;

    const shuffledPool = [...SENTENCES].sort(() => 0.5 - Math.random());
    let cardPointer = 0;

    const updatedPlayers = room.players.map(p => {
      const hand = shuffledPool.slice(cardPointer, cardPointer + 10);
      cardPointer += 10;
      return { ...p, hand, sentencesCount: hand.length, score: 0, currentSubmission: null };
    });

    const randomSituation = SITUATIONS[Math.floor(Math.random() * SITUATIONS.length)];

    await updateDoc(doc(db, 'rooms', room.id), {
      status: 'choosing',
      players: updatedPlayers,
      roundCount: 1,
      currentSituation: randomSituation,
      winnerId: null,
      logs: arrayUnion(`--- TRÒ CHƠI MỚI BẮT ĐẦU ---`)
    });
  };

  const leaveRoom = async () => {
    if (!room || !localUser) {
      setRoom(null);
      setRoomCode('');
      return;
    }

    const newPlayers = room.players.filter(p => p.id !== localUser.uid);
    const newPlayerIds = room.playerIds.filter(id => id !== localUser.uid);
    
    if (newPlayers.length === 0) {
      setRoom(null);
      setRoomCode('');
      return;
    }

    let updateData: any = {
      players: newPlayers,
      playerIds: newPlayerIds,
      logs: arrayUnion(`${localUser.displayName} đã rời phòng.`)
    };

    if (room.status !== 'waiting' && newPlayers.length < 2) {
      updateData.status = 'ended';
      updateData.logs = arrayUnion(`Trận đấu kết thúc sớm do không đủ người chơi.`);
    }

    try {
      await updateDoc(doc(db, 'rooms', room.id), updateData);
    } catch (err) {
      console.error(err);
    }

    setRoom(null);
    setRoomCode('');
  };

  const copyCode = () => {
    if (!room) return;
    navigator.clipboard.writeText(room.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) return <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white font-sans">Đang tải...</div>;

  if (!localUser) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-white font-sans">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-md w-full text-center space-y-8">
          <div className="space-y-2">
            <h1 className="text-5xl font-bold tracking-tighter bg-gradient-to-br from-indigo-400 via-purple-400 to-pink-400 bg-clip-text text-transparent">CÂU ĐỐI QUYẾT CHIẾN AI</h1>
            <p className="text-slate-400 uppercase tracking-widest text-xs font-bold">Phiên bản Tổng Tài AI Narrator</p>
          </div>
          <div className="p-8 bg-slate-900/50 border border-slate-800 rounded-3xl backdrop-blur-xl space-y-6 shadow-2xl shadow-indigo-500/10">
            <div className="space-y-4">
              <p className="text-sm font-bold text-slate-400 uppercase tracking-widest">Biệt danh của bạn</p>
              <input 
                type="text" placeholder="Ví dụ: Anh Ba Khía" value={userNameInput}
                onChange={(e) => setUserNameInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && saveUser()}
                className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-4 py-4 text-center text-xl font-bold focus:outline-none focus:border-indigo-500"
              />
            </div>
            <button 
              onClick={saveUser} 
              disabled={!userNameInput.trim() || isAuthLoading}
              className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-black text-lg hover:bg-indigo-500 disabled:opacity-50 transition-all shadow-lg shadow-indigo-500/20 flex items-center justify-center gap-2"
            >
              {isAuthLoading ? (
                <>
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ĐANG KHỞI TẠO...
                </>
              ) : (
                "CHƠI NGAY"
              )}
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="min-h-screen bg-slate-950 text-white font-sans flex items-center justify-center p-6">
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="max-w-md w-full space-y-8">
          <div className="flex items-center justify-between glass-card p-4 rounded-2xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-indigo-600 flex items-center justify-center font-black text-xl">{localUser.displayName[0]}</div>
              <p className="text-sm font-bold">{localUser.displayName}</p>
            </div>
            <button onClick={() => { localStorage.clear(); setLocalUser(null); }} className="text-xs text-slate-500 hover:text-red-400 flex items-center gap-1"><LogOut size={12} /> Đổi tên</button>
          </div>
          <div className="p-8 bg-slate-900 border border-slate-800 rounded-3xl space-y-6 shadow-2xl">
            <div className="space-y-2 text-center">
              <h3 className="text-2xl font-black">Nhập mã phòng</h3>
              <p className="text-sm text-slate-400">Bạn bè cùng mã sẽ vào chung phòng!</p>
            </div>
            <input 
              type="text" placeholder="VD: CRINGE" value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => e.key === 'Enter' && joinOrCreateRoom(roomCode)}
              className="w-full bg-slate-950 border border-slate-700 rounded-2xl px-6 py-4 text-center text-2xl font-mono tracking-widest focus:border-indigo-500 font-black"
            />
            <button 
              onClick={() => joinOrCreateRoom(roomCode)} disabled={!roomCode.trim()}
              className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-black text-lg hover:bg-indigo-500 disabled:opacity-50 transition-all shadow-lg shadow-indigo-500/20"
            >
              VÀO PHÒNG
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  const currentPlayer = room.players.find(p => p.id === localUser.uid);
  const isOwner = room.players[0]?.id === localUser.uid;
  const hasSubmitted = !!currentPlayer?.currentSubmission;

  return (
    <div className="min-h-screen bg-slate-1000 text-slate-100 font-sans p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        
        {/* Header */}
        <div className="flex items-center justify-between glass-card p-4 rounded-3xl">
          <div className="flex items-center gap-6">
            <div>
              <span className="text-[10px] text-slate-500 uppercase tracking-tighter font-bold">Mã phòng</span>
              <button onClick={copyCode} className="flex items-center gap-2 font-mono text-xl font-black text-indigo-400">
                {room.code}{copied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
              </button>
            </div>
            <div className="h-8 w-[1px] bg-slate-800" />
            <div>
              <span className="text-[10px] text-slate-500 uppercase tracking-tighter font-bold">Vòng</span>
              <p className="font-black text-xl">{room.roundCount}</p>
            </div>
          </div>
          <button onClick={leaveRoom} className="p-3 bg-slate-900 border border-slate-800 rounded-2xl hover:text-red-400 flex items-center gap-2 text-sm font-bold">
            <LogOut size={18} /> THOÁT
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="lg:col-span-3 space-y-6">
            
            {room.status === 'waiting' && (
              <div className="flex flex-col items-center justify-center min-h-[500px] border-2 border-dashed border-slate-800 rounded-4xl bg-slate-950/30">
                <Users size={48} className="text-slate-700 mb-4" />
                <h2 className="text-2xl font-black mb-2">Đang đợi người chơi... ({room.players.length}/5)</h2>
                <div className="mt-8 flex flex-wrap justify-center gap-6">
                  {room.players.map((p, i) => (
                    <motion.div key={p.id} initial={{ scale: 0.8 }} animate={{ scale: 1 }} className="flex flex-col items-center gap-2">
                      <div className="w-20 h-20 rounded-full bg-indigo-600 flex items-center justify-center text-3xl font-black shadow-2xl border-4 border-slate-900">{p.name[0]}</div>
                      <span className="text-xs font-bold text-slate-400">{p.name} {i === 0 && "👑"}</span>
                    </motion.div>
                  ))}
                </div>
                {room.players.length >= 2 && (
                  <button onClick={startGame} className="mt-12 px-12 py-5 bg-indigo-600 rounded-3xl font-black text-xl hover:bg-indigo-500 shadow-2xl shadow-indigo-500/30 flex items-center gap-4 active:scale-95">
                    <Play fill="currentColor" /> CHIẾN LUÔN
                  </button>
                )}
              </div>
            )}

            {room.status === 'choosing' && (
              <div className="flex flex-col items-center justify-center min-h-[500px] bg-slate-900/50 rounded-4xl border border-slate-800 p-8 text-center">
                <div className="w-20 h-20 bg-indigo-600 rounded-full flex items-center justify-center mb-6 animate-bounce shadow-xl shadow-indigo-500/20">
                  <Star className="text-white" size={40} />
                </div>
                <h3 className="text-2xl font-black mb-2 uppercase tracking-tighter">Vòng đấu bắt đầu!</h3>
                <p className="text-slate-400 max-w-sm">Dựa vào tình huống bên dưới, hãy chọn câu đối "cringe" nhất từ tay của bạn.</p>
              </div>
            )}

            {(room.status === 'choosing' || room.status === 'results') && (
              <div className="space-y-6">
                {/* Situation Box */}
                <motion.div initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="p-8 bg-indigo-600 rounded-4xl shadow-2xl relative overflow-hidden">
                  <div className="absolute top-0 right-0 p-4 opacity-10"><MessageSquare size={120} /></div>
                  <div className="relative z-10 space-y-4">
                    <span className="bg-white/20 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest">Tình huống:</span>
                    <h2 className="text-2xl md:text-3xl font-black leading-tight italic">"{room.currentSituation}"</h2>
                  </div>
                </motion.div>

                {room.status === 'choosing' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between">
                      <h3 className="font-black text-xl flex items-center gap-2"><div className="w-3 h-3 bg-indigo-400 rounded-full animate-ping" /> Chọn bộ mặt của bạn:</h3>
                      <div className="text-slate-500 text-sm font-bold flex items-center gap-2"><Clock size={16} /> Nhánh nhất có thể!</div>
                    </div>
                    {hasSubmitted ? (
                      <div className="p-12 border-2 border-dashed border-slate-800 rounded-4xl flex flex-col items-center justify-center bg-slate-950/20 text-slate-500">
                        <Check className="text-green-500 mb-4" size={48} />
                        <p className="font-bold">Bạn đã gửi câu: <span className="text-indigo-400">"{currentPlayer?.currentSubmission?.text}"</span></p>
                        <p className="text-xs mt-2 uppercase tracking-widest font-bold">Đợi các đồng chí khác...</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {currentPlayer?.hand.map((s, i) => (
                          <motion.button
                            key={s.id} whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}
                            onClick={() => submitResponse(i)}
                            className="bg-slate-900 border border-slate-800 p-6 rounded-3xl text-left hover:border-indigo-500 transition-all group"
                          >
                            <p className="text-lg font-bold mb-2 group-hover:text-indigo-400 transition-colors">"{s.text}"</p>
                            <div className="flex items-center justify-between text-[10px] uppercase font-black text-slate-600">
                              <span className="flex items-center gap-1"><Zap size={10} className="text-indigo-500" /> Độ mặn: ?</span>
                              <span className="group-hover:text-indigo-500">CHỌN CÂU NÀY</span>
                            </div>
                          </motion.button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {room.status === 'results' && (
                  <div className="space-y-6">
                    {/* Round Results Header */}
                    <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="p-8 bg-slate-900 border-2 border-indigo-500 rounded-4xl relative overflow-hidden">
                      <div className="absolute top-0 right-0 p-4 opacity-5"><Star size={100} /></div>
                      <div className="space-y-6">
                        <div className="flex items-center gap-4">
                          <div className="w-16 h-16 rounded-full bg-indigo-600 flex items-center justify-center text-3xl font-black shadow-lg shadow-indigo-500/20">!</div>
                          <div>
                            <h4 className="text-sm font-bold text-slate-500 uppercase tracking-widest">Kết quả vòng này:</h4>
                            <p className="text-2xl font-black text-slate-200">Mọi người đã lộ mặt!</p>
                          </div>
                        </div>
                        <div className="p-5 bg-slate-950 rounded-2xl border border-slate-800 italic text-indigo-300">
                          Mỗi người chơi được cộng điểm dựa trên câu đối đã chọn. Ai đạt 10 điểm trước sẽ thắng cuộc!
                        </div>
                        {isOwner && (
                          <button onClick={nextRound} className="w-full py-4 bg-indigo-600 rounded-2xl font-black hover:bg-indigo-500 shadow-xl active:scale-95 transition-all">TIẾP TỤC VÒNG {room.roundCount + 1}</button>
                        )}
                      </div>
                    </motion.div>

                    {/* Submissions comparison */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {room.players.map(p => (
                        <div key={p.id} className="p-4 rounded-3xl border border-slate-800 bg-slate-900 flex flex-col gap-2">
                          <div className="flex items-center justify-between text-xs font-bold text-slate-500 font-mono">
                            <span>{p.name}</span>
                            <span className="text-yellow-400">+{p.currentSubmission?.points} ĐIỂM</span>
                          </div>
                          <p className="font-bold leading-tight italic">"{p.currentSubmission?.text}"</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {room.status === 'ended' && (
                  <div className="flex flex-col items-center justify-center min-h-[500px] bg-slate-900 border-2 border-yellow-500/50 rounded-4xl p-12 text-center animate-in fade-in zoom-in duration-500">
                    <div className="w-24 h-24 bg-yellow-500 rounded-full flex items-center justify-center mb-8 shadow-2xl shadow-yellow-500/30">
                      <Trophy size={48} className="text-slate-900" />
                    </div>
                    <h2 className="text-5xl font-black mb-2 text-yellow-400 tracking-tighter uppercase">CHÚNG TA CÓ NHÀ VÔ ĐỊCH!</h2>
                    <p className="text-2xl font-bold mb-8">{room.players.find(p => p.id === room.winnerId)?.name} đã đạt 10 điểm trước!</p>
                    
                    <div className="w-full max-w-md space-y-3 mb-12">
                      <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest">Bảng xếp hạng tổng kết:</h3>
                      {room.players.slice().sort((a, b) => b.score - a.score).map((p, i) => (
                        <div key={p.id} className={cn(
                          "p-4 rounded-2xl border flex items-center justify-between",
                          p.id === room.winnerId ? "bg-yellow-400/10 border-yellow-400" : "bg-slate-900 border-slate-800"
                        )}>
                          <div className="flex items-center gap-4">
                            <span className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center font-bold">{i + 1}</span>
                            <span className="font-bold">{p.name}</span>
                          </div>
                          <span className="font-black text-xl text-yellow-500">{p.score}</span>
                        </div>
                      ))}
                    </div>

                    {isOwner && (
                      <button onClick={resetGame} className="px-12 py-5 bg-indigo-600 rounded-3xl font-black text-xl hover:bg-indigo-500 shadow-2xl shadow-indigo-500/30 flex items-center gap-4 active:scale-95 transition-all">
                        <Play fill="currentColor" /> CHƠI LẠI TRẬN MỚI
                      </button>
                    )}
                  </div>
                )}

              </div>
            )}
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            <div className="glass-card rounded-4xl p-6 border border-slate-800">
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-6 border-b border-slate-800 pb-2">Người chơi & Điểm</h3>
              <div className="space-y-4">
                {room.players.map(p => (
                  <div key={p.id} className="flex items-center justify-between group">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center font-bold text-sm border-2 border-slate-700 group-hover:border-indigo-500 transition-colors uppercase">{p.name[0]}</div>
                      <div className="flex flex-col">
                        <span className="text-sm font-bold truncate max-w-[100px]">{p.name}</span>
                        <div className="flex items-center gap-1.5">
                          <Check size={10} className={p.currentSubmission || room.status === 'results' ? "text-green-500" : "text-slate-700"} />
                          <span className="text-[10px] text-slate-500 font-medium">{p.currentSubmission || room.status === 'results' ? "Đã chọn" : "Đang chờ..."}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col items-end">
                      <div className="bg-indigo-500/10 px-3 py-1 rounded-xl border border-indigo-500/20 font-black text-indigo-400">
                        {p.score || 0} / 10
                      </div>
                      <div className="w-16 h-1 bg-slate-800 mt-1 rounded-full overflow-hidden">
                        <div className="h-full bg-indigo-500 transition-all duration-500" style={{ width: `${Math.min((p.score || 0) * 10, 100)}%` }} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="glass-card rounded-4xl p-6 border border-slate-800 h-64 flex flex-col">
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-4">Nhật ký ván</h3>
              <div className="flex-1 overflow-y-auto space-y-2 pr-2 custom-scrollbar">
                {room.logs.slice().reverse().map((log, i) => (
                  <div key={i} className="text-[10px] opacity-50 p-2 bg-slate-950 rounded-lg">{log}</div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <style>{`.glass-card { background: rgba(15, 23, 42, 0.4); backdrop-filter: blur(20px); border: 1px solid rgba(255,255,255,0.05); } .custom-scrollbar::-webkit-scrollbar { width: 3px; } .custom-scrollbar::-webkit-scrollbar-thumb { background: #334155; border-radius: 10px; } .bg-slate-1000 { background: #020617; } .rounded-4xl { border-radius: 2.5rem; }`}</style>
    </div>
  );
}
