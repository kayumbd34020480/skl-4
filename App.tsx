
import React, { useState, useEffect } from 'react';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  onAuthStateChanged,
  signOut,
  deleteUser
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { auth } from './services/firebase';
import { db } from './services/db';
import { User, AuthState, WorkLog } from './types';
import Layout from './components/Layout';
import AttendanceComponent from './components/Attendance';
import WorkLogComponent from './components/WorkLog';
import AdminPanel from './components/AdminPanel';

const App: React.FC = () => {
  const [authState, setAuthState] = useState<AuthState>({ user: null, isAuthenticated: false });
  const [loading, setLoading] = useState(true);
  const [showLanding, setShowLanding] = useState(true);
  const [isLoginView, setIsLoginView] = useState(true);
  const [showContact, setShowContact] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [recentLogs, setRecentLogs] = useState<WorkLog[]>([]);
  const [latestTip, setLatestTip] = useState<WorkLog | null>(null);
  const [latestDeduction, setLatestDeduction] = useState<WorkLog | null>(null);
  const [historyDateFilter, setHistoryDateFilter] = useState<string>('');

  const [email, setEmail] = useState(''); 
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');

  const ADMIN_EMAIL = "kayumislam1001@gmail.com";

  useEffect(() => {
    let unsubscribeUser: (() => void) | undefined;
    let unsubscribeLogs: (() => void) | undefined;

    const unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      if (unsubscribeUser) unsubscribeUser();
      if (unsubscribeLogs) unsubscribeLogs();

      if (firebaseUser) {
        // Fetch user data first before turning off loading to prevent flicker
        unsubscribeUser = db.subscribeToUser(firebaseUser.uid, (userData) => {
          if (userData) {
            setAuthState({ user: userData, isAuthenticated: true });
          } else {
            setAuthState({ user: null, isAuthenticated: false });
          }
          // Only stop loading once we've attempted to fetch the user record
          setLoading(false);
        });

        unsubscribeLogs = db.subscribeToWorkLogs(firebaseUser.uid, (logs) => {
          setRecentLogs(logs);
          
          // Handle Tips Notification
          const tip = logs.find(l => l.platform === 'Tips');
          if (tip) {
            const acknowledgedId = localStorage.getItem(`ack_tip_${firebaseUser.uid}`);
            if (acknowledgedId !== tip.id) {
              setLatestTip(tip);
            } else {
              setLatestTip(null);
            }
          } else {
            setLatestTip(null);
          }

          // Handle Deduction Notification
          const deduction = logs.find(l => l.platform === 'Deduction');
          if (deduction) {
            const acknowledgedId = localStorage.getItem(`ack_deduct_${firebaseUser.uid}`);
            if (acknowledgedId !== deduction.id) {
              setLatestDeduction(deduction);
            } else {
              setLatestDeduction(null);
            }
          } else {
            setLatestDeduction(null);
          }
        });
      } else {
        setAuthState({ user: null, isAuthenticated: false });
        setRecentLogs([]);
        setLatestTip(null);
        setLatestDeduction(null);
        setLoading(false);
      }
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeUser) unsubscribeUser();
      if (unsubscribeLogs) unsubscribeLogs();
    };
  }, []);

  const handleThankYou = () => {
    if (latestTip && authState.user) {
      localStorage.setItem(`ack_tip_${authState.user.id}`, latestTip.id);
      setLatestTip(null);
    }
  };

  const handleAcknowledgeDeduction = () => {
    if (latestDeduction && authState.user) {
      localStorage.setItem(`ack_deduct_${authState.user.id}`, latestDeduction.id);
      setLatestDeduction(null);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');
    
    const sanitizedEmail = email.toLowerCase().trim();
    const sanitizedPassword = password.trim();

    if (!sanitizedEmail || !sanitizedPassword) {
      setError("Email and password are required.");
      return;
    }

    try {
      await signInWithEmailAndPassword(auth, sanitizedEmail, sanitizedPassword);
    } catch (err: any) {
      console.warn("Auth: Login failed", err.code);
      let msg = 'Invalid email or password.';
      if (err.code === 'auth/invalid-email') msg = 'Email format is incorrect.';
      if (err.code === 'auth/user-disabled') msg = 'This account has been disabled.';
      if (err.code === 'auth/invalid-credential') msg = 'Wrong email or password. Please try again.';
      setError(msg);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');
    
    const normalizedEmail = email.toLowerCase().trim();
    const cleanPassword = password.trim();

    if (cleanPassword.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    try {
      const userCredential = await createUserWithEmailAndPassword(auth, normalizedEmail, cleanPassword);
      const firebaseUser = userCredential.user;

      try {
        const role = normalizedEmail === ADMIN_EMAIL ? 'admin' : 'user';
        const newUser: User = {
          id: firebaseUser.uid,
          email: normalizedEmail,
          username: normalizedEmail.split('@')[0],
          fullName: fullName.trim() || normalizedEmail.split('@')[0],
          role: role, 
          joinedAt: new Date().toISOString(),
          totalEarnings: 0
        };
        await db.saveUser(newUser);
        await signOut(auth);
        setSuccessMessage(`Account created! Please sign in with your email.`);
        setIsLoginView(true);
        setFullName('');
        setPassword('');
        setEmail('');
      } catch (innerError: any) {
        await deleteUser(firebaseUser);
        throw innerError;
      }
    } catch (err: any) {
      console.error("Auth: Signup failed", err.code);
      let msg = 'Signup failed. Please try again.';
      if (err.code === 'auth/email-already-in-use') msg = 'This email is already in use.';
      if (err.code === 'auth/invalid-email') msg = 'Invalid email format.';
      if (err.code === 'auth/weak-password') msg = 'Password is too weak.';
      setError(msg);
    }
  };

  const handleLogout = async () => {
    setLoading(true);
    await signOut(auth);
    setShowLanding(true); // Return to landing on explicit logout
  };

  // 1. Loading State (Splash Screen)
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-6 space-y-6">
        <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
        <div className="text-white font-bold animate-pulse text-sm tracking-[0.3em] uppercase">SKL TECH ZONE</div>
      </div>
    );
  }

  // 2. Unauthenticated State (Landing Page or Auth Screen)
  if (!authState.isAuthenticated) {
    // Show Landing Page first
    if (showLanding) {
      return (
        <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4 relative overflow-hidden">
          {/* Animated Background Elements */}
          <div className="absolute top-0 left-0 w-96 h-96 bg-indigo-600/10 rounded-full blur-[100px] -translate-x-1/2 -translate-y-1/2 animate-pulse"></div>
          <div className="absolute bottom-0 right-0 w-96 h-96 bg-violet-600/10 rounded-full blur-[100px] translate-x-1/2 translate-y-1/2 animate-pulse" style={{ animationDelay: '1s' }}></div>

          <div className="w-full max-w-lg relative z-10 text-center">
            <div className="bg-indigo-600 inline-flex p-4 rounded-3xl mb-8 shadow-2xl shadow-indigo-500/30 ring-4 ring-indigo-500/10 animate-bounce">
              <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            
            <h1 className="text-4xl sm:text-5xl font-black text-white tracking-tighter mb-4 leading-none italic uppercase">
              🚀 SKL Tech Zone
            </h1>
            
            <p className="text-indigo-400 font-black text-sm sm:text-base uppercase tracking-[0.2em] mb-8">
              Smart Work & Payment Management App
            </p>

            <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-[2.5rem] p-6 sm:p-10 mb-10 shadow-2xl">
              <p className="text-slate-300 text-base sm:text-lg font-medium leading-relaxed mb-6">
                SKL Tech Zone হলো একটি আধুনিক প্ল্যাটফর্ম যেখানে ওয়ার্কারদের কাজ ম্যানেজমেন্ট, কাজ জমা, অ্যাডমিন অ্যাপ্রুভাল এবং পেমেন্ট—সবকিছু এক জায়গা থেকে স্মার্টভাবে কন্ট্রোল করা হয়।
              </p>
              <div className="h-px w-20 bg-indigo-500/30 mx-auto mb-6"></div>
              <p className="text-white font-black text-xs sm:text-sm uppercase tracking-widest">
                सहজ ব্যবহার, স্বচ্ছ সিস্টেম এবং দ্রুত প্রসেসিং—সবকিছুই এক অ্যাপে।
              </p>
            </div>

            <button 
              onClick={() => setShowLanding(false)}
              className="w-full sm:w-auto px-12 py-5 bg-indigo-600 text-white font-black rounded-2xl hover:bg-indigo-500 hover:scale-105 active:scale-95 transition-all shadow-2xl shadow-indigo-500/20 text-sm uppercase tracking-widest mb-12"
            >
              Get Started
            </button>

            <div className="flex flex-col items-center gap-2">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center">
                  <span className="text-xs">👨‍💻</span>
                </div>
                <span className="text-slate-500 text-[10px] font-black uppercase tracking-widest">Developer</span>
              </div>
              <p className="text-indigo-400 font-bold text-sm">MD Kayum Islam</p>
            </div>
          </div>
        </div>
      );
    }

    // Show Auth Screen (Login/Signup)
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="w-full max-w-md"> {/* Corrected typo from max-sm to max-w-md for better desktop appearance */}
          <div className="text-center mb-8">
            <button onClick={() => setShowLanding(true)} className="inline-block bg-indigo-600 p-3 rounded-xl mb-4 shadow-2xl shadow-indigo-500/20 active:scale-90 transition-all">
              <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </button>
            <h1 className="text-3xl font-black text-white tracking-tighter uppercase italic leading-none">SKL TECH ZONE</h1>
            <p className="text-slate-500 mt-2 font-bold text-[10px] uppercase tracking-widest">Team Portal Access</p>
          </div>

          <div className="bg-white rounded-[2rem] p-6 sm:p-10 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-600/5 rounded-full -mr-16 -mt-16 blur-3xl"></div>
            
            <div className="flex mb-8 bg-slate-100 p-1 rounded-2xl relative z-10">
              <button onClick={() => { setIsLoginView(true); setError(''); }} className={`flex-1 py-3 rounded-xl text-xs sm:text-sm font-black transition-all ${isLoginView ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'}`}>LOGIN</button>
              <button onClick={() => { setIsLoginView(false); setError(''); }} className={`flex-1 py-3 rounded-xl text-xs sm:text-sm font-black transition-all ${!isLoginView ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'}`}>SIGN UP</button>
            </div>
            
            {successMessage && <div className="bg-emerald-50 text-emerald-700 p-4 rounded-2xl text-xs font-bold mb-6 border border-emerald-100 animate-in slide-in-from-top-2">{successMessage}</div>}
            {error && <div className="bg-red-50 text-red-600 p-4 rounded-2xl text-xs font-bold mb-6 border border-red-100 animate-in shake-in">{error}</div>}
            
            <form onSubmit={isLoginView ? handleLogin : handleSignup} className="space-y-5 relative z-10" autoComplete="on">
              {!isLoginView && (
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">Full Name</label>
                  <input required type="text" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-medium" placeholder="Your Name" />
                </div>
              )}
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">Email Address</label>
                <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-medium" placeholder="example@gmail.com" />
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">Password</label>
                <input required type="password" autoComplete={isLoginView ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-medium" placeholder="••••••••" />
              </div>
              <button type="submit" className="w-full py-5 bg-indigo-600 text-white font-black rounded-2xl hover:bg-indigo-700 active:scale-95 shadow-lg shadow-indigo-100 transition-all uppercase tracking-[0.1em] text-xs sm:text-sm">
                {isLoginView ? 'Sign In' : 'Create Account'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // 3. Authenticated State (Main App)
  const user = authState.user!;

  if (user.isBanned && user.role !== 'admin') {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white rounded-[2rem] p-10 text-center shadow-2xl relative overflow-hidden">
          <div className="absolute inset-0 bg-red-600/5 pointer-events-none"></div>
          <div className="bg-red-100 text-red-600 w-20 h-20 rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-lg shadow-red-100">
            <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
          </div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight mb-2">ACCESS BANNED</h2>
          <p className="text-slate-500 font-bold text-xs uppercase tracking-widest leading-relaxed">
            Your account has been suspended by the administrator. 
            Please contact support if you think this is a mistake.
          </p>
          <div className="mt-8 pt-8 border-t border-slate-100">
            <button 
              onClick={handleLogout}
              className="w-full py-4 bg-slate-900 text-white font-black rounded-xl hover:bg-slate-800 transition-all uppercase tracking-widest text-xs"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const pendingLogs = recentLogs.filter(l => l.status === 'pending');
  const approvedLogs = recentLogs.filter(l => l.status === 'approved').filter(l => historyDateFilter === '' || l.date === historyDateFilter);

  return (
    <Layout user={user} onLogout={handleLogout}>
      <div className="space-y-4 mb-6 sticky top-20 z-40">
        {latestTip && (
          <div className="bg-gradient-to-r from-emerald-400 via-emerald-600 to-emerald-400 bg-[length:200%_100%] animate-gradient p-0.5 rounded-2xl shadow-xl">
            <div className="bg-white rounded-[0.9rem] p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="bg-emerald-100 p-2.5 rounded-xl text-xl animate-bounce flex-shrink-0">🎁</div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-black text-slate-900 leading-none">New Gift!</h3>
                  <p className="text-[11px] text-slate-600 font-bold truncate">
                    ৳{latestTip.earning} bonus: <span className="text-emerald-700 italic">"{latestTip.description}"</span>
                  </p>
                </div>
              </div>
              <button onClick={handleThankYou} className="bg-slate-900 text-white px-4 py-2 rounded-lg font-black text-[10px] hover:bg-slate-800 transition-all whitespace-nowrap flex-shrink-0 uppercase">Thanks!</button>
            </div>
          </div>
        )}

        {latestDeduction && (
          <div className="bg-gradient-to-r from-red-400 via-red-600 to-red-400 bg-[length:200%_100%] animate-gradient p-0.5 rounded-2xl shadow-xl">
            <div className="bg-white rounded-[0.9rem] p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="bg-red-100 p-2.5 rounded-xl text-xl animate-pulse flex-shrink-0">⚠️</div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-black text-red-600 leading-none">Balance Removed</h3>
                  <p className="text-[11px] text-slate-600 font-bold truncate">
                    ৳{Math.abs(latestDeduction.earning)} deducted: <span className="text-slate-900 italic">"{latestDeduction.description}"</span>
                  </p>
                </div>
              </div>
              <button onClick={handleAcknowledgeDeduction} className="bg-red-600 text-white px-3 sm:px-4 py-2 rounded-lg font-black text-[10px] hover:bg-red-700 transition-all whitespace-nowrap uppercase flex-shrink-0">Got it</button>
            </div>
          </div>
        )}
      </div>

      {user.role === 'admin' ? (
        <AdminPanel />
      ) : (
        <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-500">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
            <div className="px-1">
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight leading-none">Hi, {user.fullName}!</h2>
              <p className="text-slate-500 text-sm font-medium mt-2 italic">Real-time Dashboard • Synchronized</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-sm flex items-center justify-between ring-1 ring-slate-100 group relative">
               <div className="flex items-center">
                 <div className="mr-3 sm:mr-4 bg-indigo-50 text-indigo-600 p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl">
                   <svg className="w-5 h-5 sm:w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                 </div>
                 <div>
                   <p className="text-[9px] sm:text-[10px] uppercase font-black text-slate-400 tracking-widest mb-0.5">Approved Balance</p>
                   <p className="text-xl sm:text-2xl font-black text-slate-900">৳ {user.totalEarnings.toLocaleString()}</p>
                 </div>
               </div>
               
               {/* Contact Button for Workers */}
               <button 
                 onClick={() => setShowContact(true)}
                 className="ml-4 p-2.5 bg-slate-50 text-slate-400 rounded-xl hover:bg-indigo-50 hover:text-indigo-600 transition-all active:scale-90 border border-slate-100"
                 title="Contact Admin"
               >
                 <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                   <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                 </svg>
               </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
            {/* Left Column: Attendance, Pending, and History */}
            <div className="lg:col-span-4 space-y-6 sm:space-y-8">
              <AttendanceComponent user={user} />
              
              <div className="bg-amber-50/50 rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-amber-100 shadow-sm">
                <h3 className="font-black text-amber-900 mb-4 flex items-center uppercase text-[10px] tracking-widest">
                  Pending Approval ({pendingLogs.length})
                </h3>
                <div className="space-y-2">
                  {pendingLogs.map(log => (
                    <div key={log.id} className="bg-white p-3 rounded-xl border border-amber-100 flex justify-between items-center shadow-sm">
                      <div className="min-w-0 flex-1 mr-2">
                        <p className="text-[11px] font-black text-slate-900 truncate">{log.description}</p>
                        <p className="text-[9px] text-slate-400 font-bold">{log.platform}</p>
                      </div>
                      <p className="text-xs font-black text-amber-600 whitespace-nowrap">৳{log.earning}</p>
                    </div>
                  ))}
                  {pendingLogs.length === 0 && <p className="text-[10px] text-amber-600/60 italic text-center py-2 font-bold uppercase">No pending items</p>}
                </div>
              </div>

              {/* Transaction Feed */}
              <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden ring-1 ring-slate-100">
                <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/50 flex flex-col gap-3">
                  <h3 className="font-black text-slate-900 uppercase text-[10px] tracking-widest">Transaction Feed</h3>
                  <div className="flex items-center gap-2">
                    <input 
                      type="date" 
                      value={historyDateFilter}
                      onChange={(e) => setHistoryDateFilter(e.target.value)}
                      className="flex-1 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-[10px] font-black text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                    {historyDateFilter && (
                      <button 
                        onClick={() => setHistoryDateFilter('')}
                        className="bg-slate-200 text-slate-600 px-2 py-1.5 rounded-lg text-[9px] font-black"
                      >
                        CLEAR
                      </button>
                    )}
                  </div>
                </div>
                <div className="divide-y divide-slate-100 max-h-[400px] overflow-y-auto custom-scrollbar">
                  {approvedLogs.map(log => (
                    <div key={log.id} className={`p-4 flex items-center justify-between transition-colors hover:bg-slate-50/30 ${log.platform === 'Tips' ? 'bg-emerald-50/30' : log.platform === 'Deduction' ? 'bg-red-50/30' : ''}`}>
                      <div className="flex items-center space-x-3 min-w-0">
                        <div className={`flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-[10px] font-black ${log.platform === 'YouTube' ? 'bg-red-50 text-red-600' : log.platform === 'TikTok' ? 'bg-slate-900 text-white' : log.platform === 'Facebook' ? 'bg-blue-50 text-blue-600' : log.platform === 'Deduction' ? 'bg-red-600 text-white' : 'bg-emerald-100 text-emerald-600'}`}>
                          {log.platform === 'YouTube' ? 'YT' : log.platform === 'TikTok' ? 'TT' : log.platform === 'Facebook' ? 'FB' : log.platform === 'Deduction' ? '!!' : '🎁'}
                        </div>
                        <div className="truncate">
                          <p className="text-xs font-black text-slate-900 truncate max-w-[120px]">{log.description}</p>
                          <p className="text-[9px] text-slate-400 uppercase font-bold">{log.date}</p>
                        </div>
                      </div>
                      <div className="text-right flex-shrink-0 ml-2">
                        <p className={`text-xs font-black ${log.earning < 0 ? 'text-red-600' : log.platform === 'Tips' ? 'text-emerald-600' : 'text-emerald-600'}`}>
                          {log.earning > 0 ? '+' : ''}৳{log.earning.toLocaleString()}
                        </p>
                        <span className={`text-[8px] font-black uppercase ${log.platform === 'Deduction' ? 'text-red-500' : 'text-emerald-500'}`}>
                          {log.platform === 'Deduction' ? 'REMOVED' : log.platform === 'Tips' ? 'GIFT' : 'Approved'}
                        </span>
                      </div>
                    </div>
                  ))}
                  {approvedLogs.length === 0 && (
                    <div className="p-12 text-center text-slate-300 italic text-[10px] font-black uppercase tracking-widest leading-relaxed">
                      {historyDateFilter ? 'No items for this date' : 'No history yet'}
                    </div>
                  )}
                </div>
              </div>
            </div>
            
            {/* Right Column: Work Log Form */}
            <div className="lg:col-span-8">
              <WorkLogComponent user={user} />
            </div>
          </div>
        </div>
      )}

      {/* Contact Info Modal */}
      {showContact && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-white w-full max-w-sm rounded-[2.5rem] p-8 shadow-2xl relative overflow-hidden animate-in zoom-in-95 duration-300">
            <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-600/5 rounded-full -mr-16 -mt-16 blur-3xl"></div>
            
            <div className="flex justify-between items-center mb-8 relative z-10">
              <h2 className="text-xl font-black text-slate-900 tracking-tight uppercase">Contact Admin</h2>
              <button 
                onClick={() => setShowContact(false)}
                className="p-2 bg-slate-100 text-slate-400 rounded-full hover:bg-red-50 hover:text-red-600 transition-all"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="space-y-6 relative z-10">
              <div className="bg-slate-50 p-6 rounded-3xl border border-slate-100 group transition-all hover:border-indigo-200">
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-3">Mobile Number</p>
                <div className="flex items-center gap-4">
                  <div className="bg-indigo-600 text-white p-3 rounded-2xl shadow-lg shadow-indigo-100">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>
                  </div>
                  <a href="tel:01834020480" className="text-xl font-black text-slate-900 hover:text-indigo-600 transition-colors">01834020480</a>
                </div>
              </div>

              <div className="bg-blue-50/50 p-6 rounded-3xl border border-blue-100 group transition-all hover:border-blue-300">
                <p className="text-[9px] font-black text-blue-400 uppercase tracking-widest mb-3">Telegram</p>
                <div className="flex items-center gap-4">
                  <div className="bg-[#0088cc] text-white p-3 rounded-2xl shadow-lg shadow-blue-100">
                    <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69.01-.03.01-.14-.07-.2-.08-.06-.19-.04-.27-.02-.11.02-1.93 1.23-5.46 3.62-.51.35-.98.53-1.39.51-.46-.01-1.33-.26-1.98-.48-.8-.27-1.43-.42-1.37-.89.03-.25.38-.51 1.03-.78 4.04-1.76 6.74-2.92 8.09-3.48 3.85-1.6 4.64-1.88 5.17-1.89.11 0 .37.03.54.17.14.12.18.28.2.45-.02.07-.02.14-.03.15z"/>
                    </svg>
                  </div>
                  <a href="https://t.me/+8801834020480" target="_blank" rel="noopener noreferrer" className="text-xl font-black text-slate-900 hover:text-[#0088cc] transition-colors">01834020480</a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
};

export default App;
