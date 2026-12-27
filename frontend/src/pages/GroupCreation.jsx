import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Hash, KeyRound, Play, QrCode, Search, Sparkles, User, Users } from 'lucide-react';
import { getUserName } from '../lib/config';
import { createParty, saveRoomCredentials } from '../lib/party';
import { validRoomId } from '../lib/invite';
import { spring } from '../lib/motion';
import { toast } from '../components/ui';
import { LogoMark } from '../components/Logo3D';

const TABS = [
  { id: 'create', label: 'Create Room', icon: Sparkles },
  { id: 'join', label: 'Join with Code', icon: KeyRound },
];

export default function GroupCreation() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('create');
  const [roomName, setRoomName] = useState('');
  const [hostName, setHostName] = useState(() => getUserName() || '');
  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState(() => getUserName() || '');
  const [creating, setCreating] = useState(false);

  const normalizedCode = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const canCreate = !creating && roomName.trim().length > 0;
  const canJoin = normalizedCode.length >= 4 && validRoomId(normalizedCode);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      const cleanName = roomName.trim() || 'Movie Night';
      const cleanHost = hostName.trim() || getUserName() || 'Host';
      const id = await createParty({ name: cleanName, username: cleanHost, nowPlaying: null });
      navigate(`/room/${id}`);
    } catch (error) {
      toast(error.message || 'Could not create room', { tone: 'warn', ttl: 5000 });
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = (e) => {
    e.preventDefault();
    if (!canJoin) {
      toast('Enter a valid room code (e.g. 4EW87F)', { tone: 'warn' });
      return;
    }
    const cleanGuest = joinName.trim() || getUserName() || `Guest-${Math.floor(Math.random() * 9000 + 1000)}`;
    saveRoomCredentials(normalizedCode, { username: cleanGuest, isHost: false });
    navigate(`/room/${normalizedCode}`);
  };

  return (
    <div className="relative flex min-h-screen flex-col justify-center overflow-hidden bg-background px-[4vw] pb-20 pt-[calc(var(--nav-h,94px)+16px)]">
      <div className="pointer-events-none absolute inset-0 cinema-grid opacity-55" />
      <div className="pointer-events-none absolute left-1/2 top-1/3 h-72 w-72 -translate-x-1/2 rounded-full bg-primary/15 blur-[120px]" />

      <div className="relative mx-auto w-full max-w-md">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="mb-4 flex items-center gap-1.5 text-[12px] font-bold text-textMuted transition-colors hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={spring.soft}
          className="overflow-hidden rounded-3xl border border-white/[0.1] bg-[#0a0b12]/90 shadow-cinema backdrop-blur-xl"
        >
          <div className="h-[3px] bg-ember-gradient" />

          <div className="p-6 sm:p-7">
            {/* Header */}
            <div className="mb-6 flex items-center gap-3.5">
              <div className="relative flex-shrink-0">
                <LogoMark size={46} className="!rounded-2xl" />
                <span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full border border-white/20 bg-surfaceLift">
                  <Users className="h-3 w-3 text-primaryLight" />
                </span>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-primary">Watch Party</p>
                <h1 className="mt-0.5 font-display text-[23px] font-extrabold leading-tight tracking-tighter2 text-white">
                  {tab === 'create' ? 'Create a Room' : 'Join a Room'}
                </h1>
                <p className="mt-0.5 text-[12px] text-textMuted">
                  {tab === 'create'
                    ? 'Name your room & pick the movie inside.'
                    : 'Enter the room code shared by your friend.'}
                </p>
              </div>
            </div>

            {/* Mode Switcher */}
            <div className="mb-6 grid grid-cols-2 gap-1 rounded-2xl border border-white/[0.08] bg-black/50 p-1">
              {TABS.map((t) => {
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`relative flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12.5px] font-bold transition-colors ${
                      active ? 'text-white' : 'text-textMuted hover:text-textSub'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="party-mode-tab"
                        transition={spring.pop}
                        className="absolute inset-0 rounded-xl bg-ember-gradient shadow-glow-sm"
                      />
                    )}
                    <t.icon className="relative h-3.5 w-3.5" />
                    <span className="relative">{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Forms */}
            <AnimatePresence mode="wait">
              {tab === 'create' ? (
                <motion.form
                  key="create"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                  onSubmit={handleCreate}
                  className="flex flex-col gap-4"
                >
                  <div>
                    <label className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.16em] text-textMuted">
                      <Sparkles className="h-3 w-3 text-primaryLight" /> Room Name
                    </label>
                    <input
                      autoFocus
                      required
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      maxLength={60}
                      placeholder="Friday Night Cinema"
                      className="w-full rounded-xl border border-white/12 bg-black/55 px-4 py-3 text-sm font-medium text-white outline-none transition-colors placeholder:text-textMuted/50 focus:border-primary/60"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.16em] text-textMuted">
                      <User className="h-3 w-3 text-primaryLight" /> Host Name
                    </label>
                    <input
                      value={hostName}
                      onChange={(e) => setHostName(e.target.value)}
                      maxLength={32}
                      placeholder="Your name (e.g. Vaibhav)"
                      className="w-full rounded-xl border border-white/12 bg-black/55 px-4 py-3 text-sm font-medium text-white outline-none transition-colors placeholder:text-textMuted/50 focus:border-primary/60"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={!canCreate}
                    className={`mt-2 flex items-center justify-center gap-2 rounded-2xl py-3.5 font-display text-[15px] font-extrabold transition-all active:scale-[0.98] ${
                      canCreate
                        ? 'bg-ember-gradient text-white shadow-glow-md hover:brightness-110'
                        : 'cursor-not-allowed bg-white/[0.06] text-textMuted/60'
                    }`}
                  >
                    <Play className="h-4 w-4 fill-white" />
                    {creating ? 'Creating room…' : 'Create Room'}
                    <ChevronRight className="h-4 w-4" />
                  </button>

                  <div className="mt-2 grid grid-cols-3 gap-2 border-t border-white/[0.07] pt-4 text-center">
                    <div className="rounded-xl bg-white/[0.03] px-2 py-2.5">
                      <Search className="mx-auto mb-1 h-3.5 w-3.5 text-primaryLight" />
                      <p className="text-[10px] font-semibold text-textSub">Pick movie inside</p>
                    </div>
                    <div className="rounded-xl bg-white/[0.03] px-2 py-2.5">
                      <QrCode className="mx-auto mb-1 h-3.5 w-3.5 text-primaryLight" />
                      <p className="text-[10px] font-semibold text-textSub">QR &amp; link invite</p>
                    </div>
                    <div className="rounded-xl bg-white/[0.03] px-2 py-2.5">
                      <Hash className="mx-auto mb-1 h-3.5 w-3.5 text-primaryLight" />
                      <p className="text-[10px] font-semibold text-textSub">Room code join</p>
                    </div>
                  </div>
                </motion.form>
              ) : (
                <motion.form
                  key="join"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                  onSubmit={handleJoin}
                  className="flex flex-col gap-4"
                >
                  <div>
                    <label className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.16em] text-textMuted">
                      <Hash className="h-3 w-3 text-primaryLight" /> Room Code
                    </label>
                    <input
                      autoFocus
                      required
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))}
                      placeholder="4EW87F"
                      className="w-full rounded-xl border border-white/12 bg-black/55 px-4 py-3 text-center font-display text-xl font-extrabold tracking-[0.28em] text-white uppercase outline-none transition-colors placeholder:font-normal placeholder:tracking-[0.2em] placeholder:text-textMuted/40 focus:border-primary/60"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.16em] text-textMuted">
                      <User className="h-3 w-3 text-primaryLight" /> Your Name
                    </label>
                    <input
                      value={joinName}
                      onChange={(e) => setJoinName(e.target.value)}
                      maxLength={32}
                      placeholder="Guest"
                      className="w-full rounded-xl border border-white/12 bg-black/55 px-4 py-3 text-sm font-medium text-white outline-none transition-colors placeholder:text-textMuted/50 focus:border-primary/60"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={!canJoin}
                    className={`mt-2 flex items-center justify-center gap-2 rounded-2xl py-3.5 font-display text-[15px] font-extrabold transition-all active:scale-[0.98] ${
                      canJoin
                        ? 'bg-ember-gradient text-white shadow-glow-md hover:brightness-110'
                        : 'cursor-not-allowed bg-white/[0.06] text-textMuted/60'
                    }`}
                  >
                    <Users className="h-4 w-4" />
                    Join Room
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
