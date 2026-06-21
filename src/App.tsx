import React, { useState, useEffect } from 'react';
import { 
  Bell, 
  Clock, 
  BookOpen, 
  Plus, 
  Trash2, 
  LogOut, 
  LogIn, 
  User, 
  Sparkles, 
  RefreshCw, 
  Check, 
  Info, 
  Calendar, 
  CheckCircle2, 
  Flame, 
  Award,
  BookMarked,
  BellRing
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  collection, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  query, 
  where, 
  onSnapshot,
  getDocs
} from 'firebase/firestore';
import { signInWithPopup, signOut, onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';

import { db, auth, googleProvider, handleFirestoreError, OperationType } from './firebase';
import { Exam, Task, CustomAlert } from './types';
// @ts-ignore
import studyHero from './assets/images/study_hero_1782060946766.jpg';

// Standard motivational quotes to keep students positive (Pink/Mauve theme)
const MOTIVATIONAL_QUOTES = [
  "النجاح ليس مصادفة، بل هو عمل شاق، ومثابرة، وتعلم، ومحبة لما تفعله! ✨",
  "كل دقيقة تذاكرها اليوم هي خطوة إضافية نحو تحقيق حلمك الكبير. 📚🌸",
  "الأحلام العظيمة تتطلب جهداً عظيماً. ابدأ الآن وتوكل على الله! 💪🧁",
  "لا تقارن نفسك بأحد، قارن نفسك بأمسك، واجعل اليوم أفضل! 🌟✨",
  "السر في المضي قدماً هو البدء بثقة واكتساب العزم خطوة بخطوة. 🌸🪁",
  "قوتك الحقيقية تكمن في قدرتك على الاستمرار والنهوض بكل شغف. 💕🚀"
];

export default function App() {
  // Auth state
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  // Core Data Lists
  const [exams, setExams] = useState<Exam[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [alerts, setAlerts] = useState<CustomAlert[]>([]);

  // Local-only state when user is not logged in (to support seamless testing/use)
  const [localExams, setLocalExams] = useState<Exam[]>(() => {
    const saved = localStorage.getItem('study_exams');
    return saved ? JSON.parse(saved) : [];
  });
  const [localTasks, setLocalTasks] = useState<Task[]>(() => {
    const saved = localStorage.getItem('study_tasks');
    return saved ? JSON.parse(saved) : [];
  });
  const [localAlerts, setLocalAlerts] = useState<CustomAlert[]>(() => {
    const saved = localStorage.getItem('study_alerts');
    return saved ? JSON.parse(saved) : [];
  });

  // UI forms & controls
  const [activeTab, setActiveTab] = useState<'countdown' | 'planner' | 'alerts'>('countdown');
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [quoteIndex, setQuoteIndex] = useState(0);

  // New Exam Form
  const [newSubject, setNewSubject] = useState('');
  const [newDate, setNewDate] = useState('');
  const [newNotes, setNewNotes] = useState('');

  // New Task Form
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDuration, setNewTaskDuration] = useState<number>(30);

  // New Custom Alert Form
  const [newAlertMinutes, setNewAlertMinutes] = useState<number>(60);
  const [newAlertMsg, setNewAlertMsg] = useState('');

  // Real-time ticking state
  const [currentTime, setCurrentTime] = useState<number>(Date.now());

  // Visual feedback toasts lists
  const [toasts, setToasts] = useState<{ id: string; message: string; type: 'success' | 'alert' }[]>([]);

  // Function to show custom beautiful toast inside the app
  const showToast = (message: string, type: 'success' | 'alert' = 'success') => {
    const id = Math.random().toString(36).substring(7);
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 5000);
  };

  // Helper: Play custom chime programmatically (No external media URL required)
  const triggerAudioAlert = () => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const playNote = (freq: number, start: number, duration: number) => {
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gainNode.gain.setValueAtTime(0.2, start);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + duration);
      };
      
      const now = audioCtx.currentTime;
      playNote(440, now, 0.3); // A4
      playNote(554.37, now + 0.15, 0.3); // C#5
      playNote(659.25, now + 0.3, 0.5); // E5
    } catch (e) {
      console.warn("Audio Context is blocked or not supported by browser permission policies until interaction occurs:", e);
    }
  };

  // 1. Auth Observer
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (authUser) => {
      setUser(authUser);
      setAuthLoading(false);
      if (authUser) {
        showToast(`مرحباً بك يا ${authUser.displayName || 'صديقي'}! المزامنة السحابية فعّالة 💖`);
      }
    });
    return () => unsubscribe();
  }, []);

  // 2. Load Firestore Data in real-time if User is logged in
  useEffect(() => {
    if (!user) {
      setExams(localExams);
      setTasks(localTasks);
      setAlerts(localAlerts);
      return;
    }

    setSyncing(true);

    const examsQuery = query(collection(db, 'exams'), where('userId', '==', user.uid));
    const unsubscribeExams = onSnapshot(examsQuery, (snapshot) => {
      const data: Exam[] = [];
      snapshot.forEach(doc => {
        data.push({ id: doc.id, ...doc.data() } as Exam);
      });
      // Sort exams by date ascending
      data.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      setExams(data);
      setSyncing(false);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'exams');
      setSyncing(false);
    });

    const tasksQuery = query(collection(db, 'tasks'), where('userId', '==', user.uid));
    const unsubscribeTasks = onSnapshot(tasksQuery, (snapshot) => {
      const data: Task[] = [];
      snapshot.forEach(doc => {
        data.push({ id: doc.id, ...doc.data() } as Task);
      });
      setTasks(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'tasks');
    });

    // Custom alerts are synchronized via local storage associated with the exam
    const savedLocalAlerts = localStorage.getItem(`study_alerts_${user.uid}`);
    if (savedLocalAlerts) {
      setAlerts(JSON.parse(savedLocalAlerts));
    } else {
      setAlerts([]);
    }

    return () => {
      unsubscribeExams();
      unsubscribeTasks();
    };
  }, [user, localExams, localTasks, localAlerts]);

  // Sync state to local storage for guest mode compatibility
  useEffect(() => {
    if (!user) {
      localStorage.setItem('study_exams', JSON.stringify(localExams));
      localStorage.setItem('study_tasks', JSON.stringify(localTasks));
      localStorage.setItem('study_alerts', JSON.stringify(localAlerts));
    } else {
      localStorage.setItem(`study_alerts_${user.uid}`, JSON.stringify(alerts));
    }
  }, [localExams, localTasks, localAlerts, alerts, user]);

  // Select first exam by default when list changes and none selected
  useEffect(() => {
    const currentList = user ? exams : localExams;
    if (currentList.length > 0 && !selectedExamId) {
      setSelectedExamId(currentList[0].id);
    }
  }, [exams, localExams, user, selectedExamId]);

  // Rotates motivational quote every 20 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      setQuoteIndex(prev => (prev + 1) % MOTIVATIONAL_QUOTES.length);
    }, 20000);
    return () => clearInterval(interval);
  }, []);

  // Update real-time clock and trigger alerts
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setCurrentTime(now);

      // Check for custom alerts trigger
      const currentAlerts = user ? alerts : localAlerts;
      const currentListExams = user ? exams : localExams;

      currentAlerts.forEach((alert) => {
        if (!alert.triggered) {
          const alertTime = new Date(alert.triggeredAt).getTime();
          // If past or very close (within 10 seconds), trigger it!
          if (now >= alertTime && now <= alertTime + 15000) {
            // mark is triggered
            const updated = currentAlerts.map(a => a.id === alert.id ? { ...a, triggered: true } : a);
            if (user) {
              setAlerts(updated);
            } else {
              setLocalAlerts(updated);
            }

            const associatedExam = currentListExams.find(e => e.id === alert.examId);
            const rawSubjectName = associatedExam ? associatedExam.subject : 'الامتحان';
            
            // Trigger audio + alert visual
            triggerAudioAlert();
            showToast(`⏰ تنبيه مخصص: ${alert.message || `اقترب موعد امتحان ${rawSubjectName}!`} 💕`, 'alert');
          }
        }
      });

    }, 1000);
    return () => clearInterval(timer);
  }, [currentTime, exams, localExams, alerts, localAlerts, user]);

  // Login handler
  const handleLogin = async () => {
    try {
      setAuthLoading(true);
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      console.error(err);
      showToast("عذراً، حدث خطأ أثناء تسجيل الدخول بالخدمة السحابية.", 'alert');
    } finally {
      setAuthLoading(false);
    }
  };

  // Logout handler
  const handleLogout = async () => {
    try {
      await signOut(auth);
      setExams([]);
      setTasks([]);
      setSelectedExamId(null);
      showToast("تم تسجيل الخروج بنجاح. يمكنك المذاكرة محلياً 🌸");
    } catch (err: any) {
      console.error(err);
    }
  };

  // Exam Add handler
  const handleAddExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubject.trim()) {
      showToast("يرجى إدخال اسم المادة الدراسية للمذاكرة.", 'alert');
      return;
    }
    if (!newDate) {
      showToast("يرجى تحديد موعد وتاريخ الامتحان.", 'alert');
      return;
    }

    const examData = {
      subject: newSubject.trim(),
      date: newDate,
      notes: newNotes.trim(),
      userId: user ? user.uid : 'guest',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (user) {
      try {
        const path = 'exams';
        await addDoc(collection(db, path), examData);
        showToast(`تمت إضافة امتحان ${newSubject} للمزامنة السحابية بنجاح! 🎉`);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'exams');
      }
    } else {
      // Local addition
      const localId = 'exam_' + Math.random().toString(36).substring(7);
      const newLocalExam: Exam = { id: localId, ...examData };
      setLocalExams(prev => [...prev, newLocalExam].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()));
      setSelectedExamId(localId);
      showToast(`تم حفظ امتحان ${newSubject} محلياً بنجاح! 🌸`);
    }

    // Reset forms
    setNewSubject('');
    setNewDate('');
    setNewNotes('');
  };

  // Exam Delete Handler
  const handleDeleteExam = async (id: string, name: string) => {
    if (!confirm(`هل أنت متأكد من حذف امتحان "${name}" وجميع مهامه المرتبطة به؟`)) {
      return;
    }

    if (user) {
      try {
        await deleteDoc(doc(db, 'exams', id));
        // clean up associated tasks is handled or we clean manually in Firestore or notify user
        showToast(`تم حذف امتحان ${name} من السحابة ✨`);
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `exams/${id}`);
      }
    } else {
      setLocalExams(prev => prev.filter(e => e.id !== id));
      setLocalTasks(prev => prev.filter(t => t.examId !== id));
      setLocalAlerts(prev => prev.filter(a => a.examId !== id));
      showToast(`تم حذف امتحان ${name} محلياً.`);
    }

    if (selectedExamId === id) {
      setSelectedExamId(null);
    }
  };

  // Task Add Handler
  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExamId) {
      showToast("يرجى تحديد مادة الامتحان أولاً لإضافة مهمة مذاكرة.", 'alert');
      return;
    }
    if (!newTaskTitle.trim()) {
      showToast("الرجاء كتابة تفاصيل المهمة الدراسية.", 'alert');
      return;
    }

    const taskData = {
      title: newTaskTitle.trim(),
      examId: selectedExamId,
      completed: false,
      duration: Number(newTaskDuration) || 0,
      userId: user ? user.uid : 'guest',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (user) {
      try {
        await addDoc(collection(db, 'tasks'), taskData);
        showToast(`أضيفت المهمة "${newTaskTitle}" بنجاح في السحابة ⛅`);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'tasks');
      }
    } else {
      const localId = 'task_' + Math.random().toString(36).substring(7);
      const newLocalTask: Task = { id: localId, ...taskData };
      setLocalTasks(prev => [...prev, newLocalTask]);
      showToast(`تم حفظ المهمة "${newTaskTitle}" محلياً 🌸`);
    }

    setNewTaskTitle('');
    setNewTaskDuration(30);
  };

  // Toggle Task Completion State
  const handleToggleTask = async (task: Task) => {
    const updatedCompleted = !task.completed;

    if (user) {
      try {
        await updateDoc(doc(db, 'tasks', task.id), {
          completed: updatedCompleted,
          updatedAt: new Date().toISOString()
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `tasks/${task.id}`);
      }
    } else {
      setLocalTasks(prev => prev.map(t => t.id === task.id ? { ...t, completed: updatedCompleted, updatedAt: new Date().toISOString() } : t));
    }
  };

  // Remove Task Handler
  const handleDeleteTask = async (id: string, title: string) => {
    if (user) {
      try {
        await deleteDoc(doc(db, 'tasks', id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `tasks/${id}`);
      }
    } else {
      setLocalTasks(prev => prev.filter(t => t.id !== id));
      showToast(`تم حذف مهمة "${title}"`);
    }
  };

  // Custom Alert Add Handler
  const handleAddCustomAlert = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExamId) {
      showToast("يرجى اختيار مادة الامتحان أولاً لوضع المنبه.", 'alert');
      return;
    }

    const activeListExams = user ? exams : localExams;
    const associatedExam = activeListExams.find(e => e.id === selectedExamId);

    if (!associatedExam) return;

    const examTime = new Date(associatedExam.date).getTime();
    const alertTimeMs = examTime - (newAlertMinutes * 60 * 1000);

    if (alertTimeMs <= Date.now()) {
      showToast("عذراً، هذا التوقيت للتنبيه قد مر بالفعل! يرجى تحديد وقت بالمستقبل.", 'alert');
      return;
    }

    const alertItem: CustomAlert = {
      id: 'alert_' + Math.random().toString(36).substring(7),
      examId: selectedExamId,
      message: newAlertMsg.trim() || `تذكير: اقترب موعد امتحان ${associatedExam.subject}! حان وقت المراجعة الأخيرة 🌸`,
      triggeredAt: new Date(alertTimeMs).toISOString(),
      minutesBefore: newAlertMinutes,
      triggered: false
    };

    if (user) {
      setAlerts(prev => [...prev, alertItem]);
    } else {
      setLocalAlerts(prev => [...prev, alertItem]);
    }

    showToast(`تمت جدولة المنبه المخصص المريح لـ ${associatedExam.subject} بنجاح! ⏰🌸`);
    setNewAlertMsg('');
    setNewAlertMinutes(60);
  };

  // Delete Alert
  const handleDeleteAlert = (id: string) => {
    if (user) {
      setAlerts(prev => prev.filter(a => a.id !== id));
    } else {
      setLocalAlerts(prev => prev.filter(a => a.id !== id));
    }
    showToast("تم إلغاء المنبه.");
  };

  // Time Countdown Calculator Function
  const getCountdownValue = (examDateStr: string) => {
    const distance = new Date(examDateStr).getTime() - currentTime;
    if (distance <= 0) {
      return { totalPassed: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
    }

    const days = Math.floor(distance / (1000 * 60 * 60 * 24));
    const hours = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((distance % (1000 * 60)) / 1000);

    return { totalPassed: false, days, hours, minutes, seconds };
  };

  // Filter lists based on selected state
  const activeExams = user ? exams : localExams;
  const activeTasks = user ? tasks : localTasks;
  const activeAlerts = user ? alerts : localAlerts;

  const currentSelectedExam = activeExams.find(e => e.id === selectedExamId);
  const currentExamTasks = activeTasks.filter(t => t.examId === selectedExamId);
  const currentExamAlerts = activeAlerts.filter(a => a.examId === selectedExamId);

  // Statistics calculation
  const totalExamsCount = activeExams.length;
  const passedExamsCount = activeExams.filter(e => new Date(e.date).getTime() < currentTime).length;
  const upcomingExamsCount = totalExamsCount - passedExamsCount;

  const totalTasksCount = currentExamTasks.length;
  const completedTasksCount = currentExamTasks.filter(t => t.completed).length;
  const tasksCompletionPercent = totalTasksCount > 0 ? Math.round((completedTasksCount / totalTasksCount) * 100) : 0;
  
  const totalStudyMinutes = currentExamTasks.reduce((sum, t) => sum + (t.completed ? t.duration : 0), 0);

  return (
    <div className="min-h-screen flex flex-col selection:bg-pink-100 selection:text-pink-600 bg-[#fefcfd] text-gray-700">
      
      {/* Dynamic Slide Toasts notifications */}
      <div className="fixed top-4 left-4 right-4 md:left-auto md:right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              className={`p-4 rounded-2xl shadow-md border pointer-events-auto flex items-start gap-3 backdrop-blur-md ${
                toast.type === 'alert' 
                  ? 'bg-rose-50/95 border-rose-200 text-rose-800' 
                  : 'bg-indigo-50/95 border-purple-200 text-purple-900'
              }`}
            >
              <div className="p-1.5 rounded-xl bg-white shadow-xs">
                {toast.type === 'alert' ? <BellRing className="w-5 h-5 text-rose-500 animate-bounce" /> : <Sparkles className="w-5 h-5 text-purple-500" />}
              </div>
              <p className="text-sm font-medium leading-relaxed">{toast.message}</p>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Main Beautiful Header Navigation */}
      <header className="sticky top-0 bg-white/80 backdrop-blur-md border-b border-pink-100 z-40 transition-all">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
          
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-primary-pink to-primary-mauve flex items-center justify-center text-white font-bold text-xl shadow-sm float-effect">
              🌸
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold bg-gradient-to-r from-pink-600 to-purple-600 bg-clip-text text-transparent">
                مُذاكرة.كام
              </h1>
              <p className="text-[10px] sm:text-xs text-purple-400 font-medium">جدولك التفاعلي ومستشارك الدراسي المشرق ✨</p>
            </div>
          </div>

          {/* Slogan or live stats */}
          <div className="hidden lg:flex items-center gap-4 bg-purple-50/50 px-4 py-1.5 rounded-full border border-purple-100 text-xs text-purple-700">
            <Flame className="w-4 h-4 text-pink-500 animate-pulse" />
            <span>لدينا المذاكرة أسهل وأكثر متعة بلمسة زهرية رقيقة! 🧸</span>
          </div>

          <div className="flex items-center gap-3">
            {authLoading ? (
              <RefreshCw className="w-5 h-5 text-purple-400 animate-spin" />
            ) : user ? (
              <div className="flex items-center gap-2 bg-gradient-to-r from-pastel-pink-bg to-pastel-mauve-bg p-1 pr-3 rounded-full border border-pink-100">
                <span className="text-xs font-semibold text-gray-700 max-w-[120px] truncate hidden sm:inline">
                  {user.displayName || 'طالب متميز'}
                </span>
                <button
                  onClick={handleLogout}
                  title="تسجيل الخروج من المزامنة"
                  className="w-8 h-8 rounded-full bg-white shadow-xs hover:bg-rose-50 flex items-center justify-center text-rose-500 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
                {user.photoURL ? (
                  <img src={user.photoURL} alt="User Avatar" referrerPolicy="no-referrer" className="w-7 h-7 rounded-full shadow-xs border border-white" />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-purple-200 text-purple-700 flex items-center justify-center text-xs font-bold">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={handleLogin}
                className="flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-white border border-pink-200 hover:border-pink-300 text-pink-600 shadow-xs hover:shadow-sm transition-all"
              >
                <LogIn className="w-4 h-4" />
                <span>مزامنة سحابية (جوجل) ⛅</span>
              </button>
            )}
          </div>

        </div>
      </header>

      {/* Main Hero Container with Pink & Mauve Visuals */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-8">
        
        {/* Beautiful visual Banner */}
        <section className="bg-white rounded-3xl border border-pink-100 overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col md:flex-row relative">
          
          <div className="p-6 sm:p-8 md:w-3/5 flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-pink-100/70 text-pink-600">
                <Sparkles className="w-3.5 h-3.5 text-pink-500" />
                <span>تنظيم الوقت هو مفتاح التفوق والقمة 🏆</span>
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-purple-950 leading-tight">
                ابدأ رحلة تفوقك اليوم، رتّب جدولك وحافظ على الشغف!
              </h2>
              <p className="text-sm text-gray-500 leading-relaxed max-w-lg">
                مرحباً بك في أسهل نظام لحساب الوقت المتبقي للامتحانات بدقة متناهية بالثواني، مع جدول مهام مرن لتفصيل كل مادة بمتعة ومع التنبيهات المذكّرة.
              </p>
            </div>

            {/* Micro quote carousel */}
            <div className="bg-pastel-mauve-bg p-4 rounded-2xl border border-purple-100/80">
              <span className="text-[10px] font-bold text-primary-mauve tracking-wider uppercase block mb-1">همسة تحفيزية لليوم 🌱</span>
              <p className="text-sm font-medium text-purple-950 italic">
                {MOTIVATIONAL_QUOTES[quoteIndex]}
              </p>
            </div>
          </div>

          <div className="md:w-2/5 min-h-[220px] relative">
            <img 
              src={studyHero} 
              alt="Cozy Study Room Desk Illustration" 
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            {/* Visual gradient overlay to match mood */}
            <div className="absolute inset-0 bg-gradient-to-r from-white via-transparent to-transparent hidden md:block"></div>
          </div>

        </section>

        {/* Dashboard quick stats counter */}
        <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
          
          <div className="bg-white p-4 rounded-2xl border border-pink-100 flex items-center gap-3.5 shadow-2xs">
            <div className="w-11 h-11 rounded-xl bg-rose-50 flex items-center justify-center text-rose-500">
              <Calendar className="w-6 h-6 text-primary-pink" />
            </div>
            <div>
              <span className="text-xs text-gray-400 block">إجمالي المواد والامتحانات</span>
              <span className="text-xl font-bold text-gray-900">{totalExamsCount}</span>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-purple-100 flex items-center gap-3.5 shadow-2xs">
            <div className="w-11 h-11 rounded-xl bg-purple-50 flex items-center justify-center text-purple-500">
              <Clock className="w-6 h-6 text-primary-mauve" />
            </div>
            <div>
              <span className="text-xs text-gray-400 block font-sans">امتحانات قادمة</span>
              <span className="text-xl font-bold text-gray-900">{upcomingExamsCount}</span>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-pink-100 flex items-center gap-3.5 shadow-2xs">
            <div className="w-11 h-11 rounded-xl bg-pink-50 flex items-center justify-center text-pink-500">
              <Award className="w-6 h-6 text-pink-500" />
            </div>
            <div>
              <span className="text-xs text-gray-400 block font-sans">مسيرة المذاكرة</span>
              <span className="text-xl font-bold text-gray-900">{totalStudyMinutes} <span className="text-xs font-normal">دقيقة</span></span>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-purple-100 flex items-center gap-3.5 shadow-2xs">
            <div className="w-11 h-11 rounded-xl bg-purple-50 flex items-center justify-center text-purple-600">
              <CheckCircle2 className="w-6 h-6 text-purple-500" />
            </div>
            <div>
              <span className="text-xs text-gray-400 block font-sans">المهام المنجزة للمادة</span>
              <span className="text-xl font-bold text-gray-900">{tasksCompletionPercent}%</span>
            </div>
          </div>

        </section>

        {/* Outer Split Container */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Right Column: Exams Add Form & Lists Selection (Spans 5) */}
          <div className="lg:col-span-5 space-y-6">
            
            {/* Form Card: Add New Exam */}
            <div className="bg-white p-6 rounded-3xl border border-pink-100/95 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-pink-100/70 flex items-center justify-center text-pink-600 text-sm">✍️</div>
                <h3 className="font-bold text-gray-900 text-base">إضافة مادة وامتحان جديد</h3>
              </div>

              <form onSubmit={handleAddExam} className="space-y-4">
                
                <div className="space-y-1.5ClassName">
                  <label className="text-xs font-semibold text-gray-500 block">اسم المادة الدراسية *</label>
                  <input
                    type="text"
                    value={newSubject}
                    onChange={(e) => setNewSubject(e.target.value)}
                    placeholder="مثال: فيزياء الطاقات، الجبر الخطي، اللغة العربية"
                    className="w-full px-4 py-2.5 rounded-xl border border-pink-100 focus:outline-hidden focus:border-pink-300 focus:ring-3 focus:ring-pink-100/50 bg-[#fafafa] text-sm text-gray-800"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-500 block">تاريخ وتوقيت الامتحان *</label>
                  <input
                    type="datetime-local"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-pink-100 focus:outline-hidden focus:border-pink-300 focus:ring-3 focus:ring-pink-100/50 bg-[#fafafa] text-sm text-gray-800"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-500 block">ملاحظات مريحة وتوجيهات (اختياري)</label>
                  <textarea
                    rows={2}
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    placeholder="الأبواب الصعبة، رقم القاعة، المراجع المفيدة..."
                    className="w-full px-4 py-2.5 rounded-xl border border-pink-100 focus:outline-hidden focus:border-pink-300 focus:ring-3 focus:ring-pink-100/50 bg-[#fafafa] text-sm text-gray-800 resize-none"
                  ></textarea>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-primary-pink to-primary-mauve text-white hover:opacity-95 shadow-sm font-semibold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة للجدول</span>
                </button>

              </form>
            </div>

            {/* Exam Selectors List */}
            <div className="bg-white p-6 rounded-3xl border border-purple-100/90 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-purple-100/70 flex items-center justify-center text-purple-600 text-sm">📚</div>
                  <h3 className="font-bold text-gray-900 text-base">قائمة امتحاناتك وموادك</h3>
                </div>
                {syncing && <span className="text-[10px] text-purple-400 flex items-center gap-1"><RefreshCw className="w-3 h-3 animate-spin"/>مزامنة...</span>}
              </div>

              {activeExams.length === 0 ? (
                <div className="text-center py-8 px-4 bg-purple-50/20 rounded-2xl border border-dashed border-purple-100 space-y-2">
                  <p className="text-xs text-gray-400">لا يوجد امتحانات في جدولك حالياً.</p>
                  <p className="text-xs text-purple-400 font-medium">أضف مادتك الأولى بالأعلى لتبدأ المذاكرة! ✨</p>
                </div>
              ) : (
                <div className="space-y-3 max-h-[350px] overflow-y-auto pr-1">
                  {activeExams.map((exam) => {
                    const isSelected = exam.id === selectedExamId;
                    const cValue = getCountdownValue(exam.date);

                    return (
                      <div
                        key={exam.id}
                        onClick={() => setSelectedExamId(exam.id)}
                        className={`group relative p-3.5 rounded-2xl border cursor-pointer transition-all flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'bg-gradient-to-l from-pink-50/70 to-purple-50/70 border-pink-200 shadow-xs'
                            : 'bg-white hover:bg-pink-50/20 border-pink-100/60'
                        }`}
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-sm text-gray-800 truncate">{exam.subject}</span>
                            {cValue.totalPassed && (
                              <span className="text-[10px] bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded-full font-semibold">انتهى</span>
                            )}
                          </div>
                          
                          <div className="flex items-center gap-1.5 text-xs text-gray-400">
                            <Calendar className="w-3.5 h-3.5 text-pink-300" />
                            <span>{new Date(exam.date).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                          </div>
                        </div>

                        {/* Actions buttons */}
                        <div className="flex items-center gap-2">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteExam(exam.id, exam.subject);
                            }}
                            className="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-100 text-red-500 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                            title="حذف الامتحان"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                          
                          <div className={`w-2.5 h-2.5 rounded-full ${isSelected ? 'bg-primary-pink shadow-md' : 'bg-transparent'}`}></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

          </div>

          {/* Left Column: Countdown Details & Tasks Manager (Spans 7) */}
          <div className="lg:col-span-7 space-y-6">
            
            {/* Tab selection links */}
            <div className="flex bg-white p-1 rounded-2xl border border-pink-100 shadow-sm max-w-sm">
              <button
                onClick={() => setActiveTab('countdown')}
                className={`flex-1 py-2 text-center rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'countdown' ? 'bg-gradient-to-r from-primary-pink to-primary-mauve text-white' : 'text-gray-500 hover:bg-pink-50/30'
                }`}
              >
                🕗 عداد الوقت بالثواني
              </button>
              <button
                onClick={() => setActiveTab('planner')}
                className={`flex-1 py-2 text-center rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'planner' ? 'bg-gradient-to-r from-primary-pink to-primary-mauve text-white' : 'text-gray-500 hover:bg-pink-50/30'
                }`}
              >
                📋 جدول المهام والمذاكرة
              </button>
              <button
                onClick={() => setActiveTab('alerts')}
                className={`flex-1 py-2 text-center rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'alerts' ? 'bg-gradient-to-r from-primary-pink to-primary-mauve text-white' : 'text-gray-500 hover:bg-pink-50/30'
                }`}
              >
                ⏰ منبه تذكير لطيف
              </button>
            </div>

            {/* Conditionally Render active selected exam warning if nothing selected */}
            {!currentSelectedExam ? (
              <div className="bg-white p-10 rounded-3xl border border-pink-100 text-center space-y-4 shadow-sm">
                <div className="w-20 h-20 mx-auto rounded-full bg-pink-50 flex items-center justify-center text-4xl float-effect">🔬</div>
                <h3 className="text-lg font-bold text-gray-800">يرجى تسجيل مادتك الأولى أو اختيار مادة دراسية</h3>
                <p className="text-sm text-gray-400 max-w-sm mx-auto">
                  للبدء بمشاهدة عداد الوقت المتبقي بالثواني، وإصلاح منبهات وتفصيل مهام المراجعة، يرجى ملء الفورم الجانبي.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                
                {/* Visual state headers */}
                <div className="bg-gradient-to-l from-white to-pink-50/30 p-5 rounded-3xl border border-pink-100 flex items-center justify-between gap-4">
                  <div>
                    <span className="text-xs font-bold text-pink-500 tracking-wider">مادة الدراسة المشاهدة الآن 📘</span>
                    <h2 className="text-2xl font-black text-purple-950 mt-1">{currentSelectedExam.subject}</h2>
                    {currentSelectedExam.notes && (
                      <p className="text-xs text-gray-500 mt-1 bg-white/70 px-3 py-1.5 rounded-lg border border-pink-100/50 inline-block">{currentSelectedExam.notes}</p>
                    )}
                  </div>
                  
                  <div className="text-left">
                    <span className="text-[10px] text-gray-400 block font-sans">توقيت الامتحان</span>
                    <span className="text-xs font-bold text-purple-900">
                      {new Date(currentSelectedExam.date).toLocaleDateString('ar-EG', { weekday: 'long', month: 'numeric', day: 'numeric' })}
                    </span>
                  </div>
                </div>

                {/* TAB 1: COUNTDOWN MODULE */}
                {activeTab === 'countdown' && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white p-6 sm:p-8 rounded-3xl border border-pink-100 shadow-md space-y-8"
                  >
                    <div className="text-center space-y-2">
                      <h3 className="font-bold text-purple-950 text-base">الوقت المتبقي بدقة متناهية 🕰️</h3>
                      <p className="text-xs text-gray-400">تابع العد التنازلي خطوة بخطوة للتهيئة النفسية السليمة</p>
                    </div>

                    {/* Digital display of calculations */}
                    {(() => {
                      const timerValues = getCountdownValue(currentSelectedExam.date);
                      
                      if (timerValues.totalPassed) {
                        return (
                          <div className="p-8 rounded-2xl bg-pink-50/70 border border-pink-200 text-center space-y-2">
                            <span className="text-3xl">🎓🎉</span>
                            <h4 className="text-lg font-bold text-pink-700">بدأ الامتحان أو انتهيت منه بنجاح!</h4>
                            <p className="text-sm text-pink-600/90 max-w-xs mx-auto">نسأل الله لك كامل التفوق والدرجات العالية والتحصيل المتميز دائماً.</p>
                          </div>
                        );
                      }

                      return (
                        <div className="grid grid-cols-4 gap-3 md:gap-4 max-w-md mx-auto">
                          
                          {/* Days */}
                          <div className="bg-gradient-to-b from-white to-pastel-pink-bg p-3.5 rounded-2xl border border-pink-100/90 text-center space-y-1 shadow-sm">
                            <span className="font-mono text-3xl md:text-4xl font-extrabold text-pink-600 block">{timerValues.days}</span>
                            <span className="text-xs font-bold text-gray-400">أيام [Days]</span>
                          </div>

                          {/* Hours */}
                          <div className="bg-gradient-to-b from-white to-pastel-mauve-bg p-3.5 rounded-2xl border border-purple-100/90 text-center space-y-1 shadow-sm">
                            <span className="font-mono text-3xl md:text-4xl font-extrabold text-purple-600 block">{timerValues.hours}</span>
                            <span className="text-xs font-bold text-gray-400">ساعة [Hrs]</span>
                          </div>

                          {/* Minutes */}
                          <div className="bg-gradient-to-b from-white to-[#fffcfd] p-3.5 rounded-2xl border border-pink-100/80 text-center space-y-1 shadow-sm">
                            <span className="font-mono text-3xl md:text-4xl font-extrabold text-[#f472b6] block">{timerValues.minutes}</span>
                            <span className="text-xs font-bold text-gray-400">دقيقة [Mins]</span>
                          </div>

                          {/* Seconds */}
                          <div className="bg-gradient-to-b from-white to-purple-50/20 p-3.5 rounded-2xl border border-purple-100/80 text-center space-y-1 shadow-sm animate-pulse">
                            <span className="font-mono text-3xl md:text-4xl font-extrabold text-[#c084fc] block">{timerValues.seconds}</span>
                            <span className="text-xs font-bold text-gray-400">ثانية [Secs]</span>
                          </div>

                        </div>
                      );
                    })()}

                    {/* Study tasks progress integrated wrapper */}
                    <div className="space-y-2 pt-2 border-t border-gray-100">
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-semibold text-gray-500">معدل جاهزيتك لهذه المادة الدراسية:</span>
                        <span className="font-bold text-purple-700">{tasksCompletionPercent}%</span>
                      </div>
                      <div className="w-full bg-purple-50 rounded-full h-3.5 overflow-hidden border border-purple-100">
                        <motion.div 
                          className="bg-gradient-to-r from-primary-pink to-primary-mauve h-full rounded-full" 
                          animate={{ width: `${tasksCompletionPercent}%` }}
                          transition={{ duration: 0.6 }}
                        />
                      </div>
                      <p className="text-[11px] text-gray-400 leading-relaxed text-center block max-w-sm mx-auto">
                        {tasksCompletionPercent === 100 
                          ? "رائع جداً! لقد أكملت كل المهام المحضرة، أنت جاهز للتفوق التام! 🌟🦄" 
                          : totalTasksCount > 0 
                            ? `تبقت لديك ${totalTasksCount - completedTasksCount} مهام لإنجاز ختم المادة بالكامل وصقل الجاهزية.`
                            : "لا يوجد مهام مدخلة بعد في جدول مذاكرتك. انتقل للتبويب الثاني وأضف مهاماً!"
                        }
                      </p>
                    </div>

                  </motion.div>
                )}

                {/* TAB 2: STUDY PLANNER / TASKS MODULE */}
                {activeTab === 'planner' && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white p-6 rounded-3xl border border-pink-100 shadow-md space-y-6"
                  >
                    <div className="space-y-1">
                      <h3 className="font-bold text-purple-950 text-base">خطة المذاكرة المفصلة والمراجعات</h3>
                      <p className="text-xs text-gray-400">قسّم المنهج الدراسي الصعب إلى مهام أسهل وأبسط للسيطرة على كل الأقسام.</p>
                    </div>

                    {/* Add Task Sub Form */}
                    <form onSubmit={handleAddTask} className="bg-pink-50/10 p-4 rounded-2xl border border-pink-100/50 space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                        
                        <div className="md:col-span-6 space-y-1">
                          <label className="text-[11px] font-bold text-gray-500">اكتب المهمة (مثال: مراجعة الباب الثاني والمسائل)</label>
                          <input
                            type="text"
                            value={newTaskTitle}
                            onChange={(e) => setNewTaskTitle(e.target.value)}
                            placeholder="اسم المهمة أو الفصل..."
                            className="w-full px-3.5 py-2 text-xs rounded-xl border border-pink-100 bg-white focus:outline-hidden focus:border-pink-300 text-gray-800"
                          />
                        </div>

                        <div className="md:col-span-4 space-y-1">
                          <label className="text-[11px] font-bold text-gray-500">الموعد المستهدف (دقائق)</label>
                          <input
                            type="number"
                            min="5"
                            max="600"
                            value={newTaskDuration}
                            onChange={(e) => setNewTaskDuration(Number(e.target.value))}
                            className="w-full px-3.5 py-2 text-xs rounded-xl border border-pink-100 bg-white focus:outline-hidden focus:border-pink-300 text-gray-800"
                          />
                        </div>

                        <div className="md:col-span-2">
                          <button
                            type="submit"
                            className="w-full py-2 bg-gradient-to-r from-primary-pink to-primary-mauve text-white text-xs font-semibold rounded-xl hover:opacity-90 shadow-2xs float-effect cursor-pointer"
                          >
                            إضافة
                          </button>
                        </div>

                      </div>
                    </form>

                    {/* Tasks Checklist Grid */}
                    <div className="space-y-3">
                      <h4 className="text-xs font-bold text-purple-950 flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4 text-purple-500" />
                        <span>قائمة المهام المدخلة لختم المادة:</span>
                      </h4>

                      {currentExamTasks.length === 0 ? (
                        <div className="p-6 text-center bg-purple-50/15 rounded-2xl border border-dashed border-purple-100 space-y-1">
                          <p className="text-xs text-gray-400">لا يوجد أي خطة لمهام المذاكرة مدخلة لهذه المادة.</p>
                          <p className="text-[11px] text-pink-400">قم بإضافة مواضيع الكتاب، الفصول الصعبة، أو الأسئلة لتبسيطها الآن! ✨</p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {currentExamTasks.map((task) => (
                            <div 
                              key={task.id}
                              className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-all ${
                                task.completed 
                                  ? 'bg-rose-50/20 border-pink-200/55 line-through decoration-pink-300 text-gray-400' 
                                  : 'bg-white border-pink-100 hover:shadow-2xs'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => handleToggleTask(task)}
                                  className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all cursor-pointer ${
                                    task.completed 
                                      ? 'bg-gradient-to-tr from-primary-pink to-primary-mauve border-transparent text-white' 
                                      : 'border-pink-300 bg-white hover:bg-pink-50'
                                  }`}
                                >
                                  {task.completed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                </button>
                                <div className="text-xs">
                                  <p className="font-semibold text-gray-700">{task.title}</p>
                                  <p className="text-[10px] text-purple-400 font-sans">وقت المذاكرة المستهدف: {task.duration} دقيقة</p>
                                </div>
                              </div>

                              <button
                                onClick={() => handleDeleteTask(task.id, task.title)}
                                className="w-7 h-7 rounded-md hover:bg-red-50 text-red-500 flex items-center justify-center transition-colors"
                                title="حذف هذه المهمة الدراسية"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                  </motion.div>
                )}

                {/* TAB 3: CUSTOM ALERTS / REMINDERS */}
                {activeTab === 'alerts' && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white p-6 rounded-3xl border border-pink-100 shadow-md space-y-6"
                  >
                    <div className="space-y-1">
                      <h3 className="font-bold text-purple-950 text-base">جدولة منبه تذكير لطيف للالتحاق بالمذاكرة ⏰</h3>
                      <p className="text-xs text-gray-400">سترسل لك المنصة صوت تنبيه مريح وملاحظة منبثقة عند بلوغ الوقت المحدد.</p>
                    </div>

                    <form onSubmit={handleAddCustomAlert} className="bg-purple-50/10 p-4 rounded-2xl border border-purple-100/50 space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-gray-500 block">قبل الامتحان بـ (ساعات أو دقائق)</label>
                          <select
                            value={newAlertMinutes}
                            onChange={(e) => setNewAlertMinutes(Number(e.target.value))}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-pink-100 bg-white focus:outline-hidden focus:border-pink-300 text-xs text-gray-700"
                          >
                            <option value={15}>قبل بـ 15 دقيقة</option>
                            <option value={30}>قبل بـ 30 دقيقة</option>
                            <option value={60}>قبل بـ ساعة واحدة 🕐</option>
                            <option value={120}>قبل بـ ساعتين</option>
                            <option value={1440}>قبل بـ يوم كامل (24 ساعة) 📅</option>
                            <option value={2880}>قبل بـ يومين (48 ساعة)</option>
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-gray-500 block">رسالة تنبيهية خاصة مخصصة لك</label>
                          <input
                            type="text"
                            value={newAlertMsg}
                            onChange={(e) => setNewAlertMsg(e.target.value)}
                            placeholder="كتابة رسالة (مثال: نم جيداً وراجع الباب الأخير!)"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-pink-100 bg-white focus:outline-hidden focus:border-pink-300 text-xs text-gray-700"
                          />
                        </div>

                      </div>

                      <button
                        type="submit"
                        className="py-2 px-5 rounded-xl bg-gradient-to-r from-primary-pink to-primary-mauve text-white text-xs font-bold hover:opacity-95 shadow-sm transition-all cursor-pointer"
                      >
                        ضبط وحفظ هذا التنبيه
                      </button>
                    </form>

                    {/* List active custom alerts scheduler */}
                    <div className="space-y-3">
                      <h4 className="text-xs font-bold text-purple-950 flex items-center gap-1.5">
                        <Bell className="w-4 h-4 text-purple-600 animate-swing" />
                        <span>منبهاتك النشطة للامتحان الحالي:</span>
                      </h4>

                      {currentExamAlerts.length === 0 ? (
                        <div className="p-6 text-center bg-pink-50/10 rounded-2xl border border-pink-100/30">
                          <p className="text-xs text-gray-400">لا يوجد أي منبهات مجدولة حالياً.</p>
                          <p className="text-[10px] text-gray-400">اضبط وقتاً بالأعلى لتفعيل إشعارات المتصفح الصوتية الجميلة.</p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {currentExamAlerts.map((alert) => (
                            <div 
                              key={alert.id}
                              className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                                alert.triggered 
                                  ? 'bg-purple-50/30 border-purple-100/60 text-gray-400' 
                                  : 'bg-white border-purple-100 hover:border-purple-200'
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <span className="text-lg">{alert.triggered ? '🔔' : '⏱️'}</span>
                                <div>
                                  <p className="font-semibold text-gray-700">{alert.message}</p>
                                  <p className="text-[10px] text-gray-400">
                                    وقت الرنين المتوقع: {new Date(alert.triggeredAt).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })} 
                                    {alert.triggered ? ' (تم التنبيه بالفعل)' : ''}
                                  </p>
                                </div>
                              </div>

                              <button
                                onClick={() => handleDeleteAlert(alert.id)}
                                className="w-7 h-7 rounded-md hover:bg-rose-50 text-rose-500 flex items-center justify-center"
                                title="إلغاء المنبه"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                  </motion.div>
                )}

              </div>
            )}

          </div>

        </div>

        {/* Informative Tips Section below */}
        <section className="bg-gradient-to-tr from-pastel-pink-bg to-pastel-mauve-bg p-6 sm:p-8 rounded-3xl border border-pink-100 shadow-2xs space-y-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-white shadow-xs flex items-center justify-center">💡</div>
            <h3 className="font-bold text-purple-950 text-base">نصائح من خبراء المذاكرة لأداء أفضل وصحة نفسية عالية</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-gray-600 leading-relaxed">
            
            <div className="bg-white/80 p-4 rounded-2xl border border-pink-100/50 space-y-2">
              <span className="font-bold text-pink-600 block text-sm">🕰️ تقنية الطماطم (Pomodoro)</span>
              <p>ذاكر بتركيز تام لمدة 25 دقيقة، ثم خذ استراحة مريحة لمدة 5 دقائق لتجديد طاقتك الذهنية وإراحة عينيك.</p>
            </div>

            <div className="bg-white/80 p-4 rounded-2xl border border-pink-100/50 space-y-2">
              <span className="font-bold text-purple-600 block text-sm">🥣 الغذاء وتوازن النوم</span>
              <p>حافظ على نوم مستمر لمدة 7-8 ساعات ليلاً قبل الامتحان، فالدماغ يرتب وينظم معلوماتك المخزنة أثناء النوم.</p>
            </div>

            <div className="bg-white/80 p-4 rounded-2xl border border-pink-100/50 space-y-2">
              <span className="font-bold text-pink-600 block text-sm">☕ تذوق فواصل الراحة</span>
              <p>تمشّ واشرب بعض الماء العذب أو الشاي الدافئ، بعيداً تماماً عن الشاشات والملهيات لتسريع الحفظ والاستيعاب.</p>
            </div>

          </div>
        </section>

      </main>

      {/* Elegant, humble, sweet footer */}
      <footer className="bg-white border-t border-pink-100 mt-12 py-6 text-center text-xs text-gray-400 space-y-2">
        <p className="font-medium text-gray-500">تم التطوير بحبّ وشغف لمساعدة الطلاب على التفوق الدراسي وجمال المذاكرة 🌸</p>
        <p className="text-[10px] text-gray-400">بوابتك آمنة 100% ومشفرة بمزامنة سحابية سلسة ومرنة عبر فايربيس بالتوجيهات والمنبهات.</p>
      </footer>

    </div>
  );
}
