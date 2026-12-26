import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import {
  Lock, X, Download, Eye, ChevronDown, Clock,
  Search, Trash2, Moon, Sun,
  Bookmark, Star, ArrowDownToLine, Volume2, VolumeX
} from 'lucide-react';
import { db, auth } from './firebase';
import {
  collection,
  getDocs
} from 'firebase/firestore/lite';
import { signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'firebase/auth';
import { withTimeout, getSemester } from './utils';
import Wallet from './desk/Wallet';
import Rack from './desk/Rack';
import { getSubjectColor } from './desk/palette';
import { playPop } from './desk/sound';

const AdminSuite = lazy(() => import('./AdminSuite'));

const CACHE_KEY = 'padhleladle_cache_v1';
const VIEW_DESKTOP_KEY = 'padhleladle_view_desktop';
const VIEW_MOBILE_KEY = 'padhleladle_view';
const MUTE_KEY = 'padhleladle_muted';

const readCache = () => {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.resources) ||
      !Array.isArray(parsed.subjects) ||
      !Array.isArray(parsed.branches)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

const readView = (key, fallback) => {
  try {
    const saved = localStorage.getItem(key);
    return saved === 'rack' || saved === 'list' ? saved : fallback;
  } catch {
    return fallback;
  }
};

const readIsDesktop = () => {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia('(min-width: 760px)').matches;
};

const readMuted = () => {
  try {
    return localStorage.getItem(MUTE_KEY) === 'true';
  } catch {
    return false;
  }
};

const SEED_BRANCHES = [
  { branchCode: 'EIC', name: 'Electronics Instrumentation & Control (EIC)' },
  { branchCode: 'CSE', name: 'Computer Science & Engineering (CSE)' },
  { branchCode: 'ECE', name: 'Electronics & Communication (ECE)' },
  { branchCode: 'MECH', name: 'Mechanical Engineering (MECH)' },
  { branchCode: 'CIVIL', name: 'Civil Engineering (CIVIL)' }
];

const YEAR_LABELS = ['First Year', 'Second Year', 'Third Year', 'Fourth Year'];

export default function App() {
  const [initialCache] = useState(() => readCache());
  const [resources, setResources] = useState(() => initialCache?.resources ?? []);
  const [subjects, setSubjects] = useState(() => initialCache?.subjects ?? []);
  const [branches, setBranches] = useState(() => initialCache?.branches ?? []);
  const [loading, setLoading] = useState(() => !initialCache);
  const [loadError, setLoadError] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [currentUser, setCurrentUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [viewMode, setViewMode] = useState('viewer');

  // Theme
  const [darkMode, setDarkMode] = useState(() => {
    return (localStorage.getItem('padhleladle_theme') || localStorage.getItem('flowstate_theme') || localStorage.getItem('studyhub_theme')) === 'dark';
  });

  // Sound mute setting
  const [muted, setMuted] = useState(() => readMuted());

  // Rack / List views remembered separately for laptop and phone
  const [isDesktop, setIsDesktop] = useState(() => readIsDesktop());
  const [desktopView, setDesktopView] = useState(() => readView(VIEW_DESKTOP_KEY, 'rack'));
  const [mobileView, setMobileView] = useState(() => readView(VIEW_MOBILE_KEY, 'list'));
  const currentView = isDesktop ? desktopView : mobileView;
  const setCurrentView = (nextView) => {
    if (isDesktop) {
      setDesktopView(nextView);
    } else {
      setMobileView(nextView);
    }
  };

  // Phone wallet collapsed by default
  const [isWalletOpen, setIsWalletOpen] = useState(false);

  // Bookmarks Drawer
  const [bookmarks, setBookmarks] = useState(() => {
    const saved = localStorage.getItem('padhleladle_bookmarks') || localStorage.getItem('flowstate_bookmarks') || localStorage.getItem('studyhub_bookmarks');
    return saved ? JSON.parse(saved) : [];
  });
  const [isBookmarkDrawerOpen, setIsBookmarkDrawerOpen] = useState(false);

  // Viewer state
  const [selectedBranch, setSelectedBranch] = useState(() => {
    const saved = localStorage.getItem('padhleladle_branch');
    return saved && saved.trim() ? saved : 'EIC';
  });
  const [selectedSemester, setSelectedSemester] = useState(() => {
    const saved = parseInt(localStorage.getItem('padhleladle_semester'), 10);
    return Number.isInteger(saved) && saved >= 1 && saved <= 8 ? saved : 3;
  });
  const [selectedSubject, setSelectedSubject] = useState(() => {
    if (!initialCache) return '';
    const savedBranch = localStorage.getItem('padhleladle_branch');
    const branch = savedBranch && savedBranch.trim() ? savedBranch : 'EIC';
    const savedSem = parseInt(localStorage.getItem('padhleladle_semester'), 10);
    const sem = Number.isInteger(savedSem) && savedSem >= 1 && savedSem <= 8 ? savedSem : 3;
    const branchSubjs = initialCache.subjects.filter(s => s.branchId === branch && getSemester(s) === sem);
    return branchSubjs.length > 0 ? branchSubjs[0].id : '';
  });
  const [activeTab, setActiveTab] = useState('files');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewItem, setPreviewItem] = useState(null);

  const hasData = resources.length > 0 || subjects.length > 0 || branches.length > 0;
  const hasDataRef = useRef(hasData);
  hasDataRef.current = hasData;
  const isFirstFilterRunRef = useRef(true);
  const rackRef = useRef(null);
  const rackAnimRef = useRef({ rafId: null, targetLeft: null });

  const cancelRackGlide = () => {
    const anim = rackAnimRef.current;
    if (anim.rafId !== null) {
      cancelAnimationFrame(anim.rafId);
      anim.rafId = null;
    }
    anim.targetLeft = null;
    if (rackRef.current) {
      delete rackRef.current.dataset.gliding;
    }
  };

  useEffect(() => () => cancelRackGlide(), []);

  useEffect(() => {
    localStorage.setItem('padhleladle_theme', darkMode ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', darkMode ? 'dark' : 'light');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', darkMode ? '#0e0e13' : '#f4f2ec');
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      localStorage.setItem(MUTE_KEY, muted ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
  }, [muted]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(min-width: 760px)');
    const handleChange = (e) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    if (mq.addEventListener) {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    mq.addListener(handleChange);
    return () => mq.removeListener(handleChange);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_DESKTOP_KEY, desktopView);
    } catch {
      // Ignore storage errors
    }
  }, [desktopView]);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_MOBILE_KEY, mobileView);
    } catch {
      // Ignore storage errors
    }
  }, [mobileView]);

  useEffect(() => {
    localStorage.setItem('padhleladle_branch', selectedBranch);
  }, [selectedBranch]);

  useEffect(() => {
    localStorage.setItem('padhleladle_semester', String(selectedSemester));
  }, [selectedSemester]);

  useEffect(() => {
    cancelRackGlide();
    if (rackRef.current) {
      rackRef.current.scrollLeft = 0;
    }
  }, [selectedBranch, selectedSemester, selectedSubject, activeTab, currentView]);

  const toggleBookmark = (item) => {
    setBookmarks(prev => {
      const exists = prev.some(b => b.id === item.id);
      const updated = exists ? prev.filter(b => b.id !== item.id) : [...prev, item];
      localStorage.setItem('padhleladle_bookmarks', JSON.stringify(updated));
      return updated;
    });
    playPop(460, muted);
  };

  // Download All Current Tab Items
  const handleDownloadAll = (itemsToDownload) => {
    if (!itemsToDownload || itemsToDownload.length === 0) return;
    if (confirm(`Download all ${itemsToDownload.length} files in this view?`)) {
      itemsToDownload.forEach((item, index) => {
        setTimeout(() => {
          const downloadLink = document.createElement('a');
          downloadLink.href = item.downloadUrl || item.url;
          downloadLink.setAttribute('download', item.title || 'document');
          downloadLink.setAttribute('target', '_blank');
          document.body.appendChild(downloadLink);
          downloadLink.click();
          document.body.removeChild(downloadLink);
        }, index * 400);
      });
    }
  };

  const fetchData = async () => {
    try {
      if (!hasDataRef.current) {
        setLoading(true);
      }
      setLoadError(false);
      const [resSnap, subjSnap, branchSnap] = await Promise.all([
        withTimeout(getDocs(collection(db, 'resources'))),
        withTimeout(getDocs(collection(db, 'subjects'))),
        withTimeout(getDocs(collection(db, 'branches')))
      ]);

      const loadedResources = resSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      const loadedSubjects = subjSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      let loadedBranches = branchSnap.docs.map(d => ({ id: d.id, ...d.data() }));

      if (loadedBranches.length === 0) {
        loadedBranches = SEED_BRANCHES.map((b, idx) => ({ id: `default-${idx}`, ...b }));
      }

      setResources(loadedResources);
      setSubjects(loadedSubjects);
      setBranches(loadedBranches);

      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({
          resources: loadedResources,
          subjects: loadedSubjects,
          branches: loadedBranches
        }));
      } catch {
        // Ignore storage errors
      }

      if (loadedBranches.length > 0 && !loadedBranches.some(b => b.branchCode === selectedBranch)) {
        const fallback = loadedBranches.find(b => b.branchCode === 'EIC') || loadedBranches[0];
        setSelectedBranch(fallback.branchCode);
      }
    } catch (err) {
      console.error("Firestore sync error: ", err);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    const branchSubjs = subjects.filter(s => s.branchId === selectedBranch && getSemester(s) === selectedSemester);
    setSelectedSubject(prev => {
      if (prev && branchSubjs.some(s => s.id === prev)) {
        return prev;
      }
      return branchSubjs.length > 0 ? branchSubjs[0].id : '';
    });
  }, [selectedBranch, selectedSemester, subjects]);

  useEffect(() => {
    if (isFirstFilterRunRef.current) {
      isFirstFilterRunRef.current = false;
      return;
    }
    setSearchQuery('');
  }, [selectedBranch, selectedSemester, selectedSubject]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      if (user) {
        setIsAuthenticated(true);
        const hash = decodeURIComponent(window.location.hash);
        if (hash === '#parth!' || window.location.hash === '#parth!') {
          setViewMode('admin');
        }
      } else {
        setIsAuthenticated(false);
        setViewMode('viewer');
      }
    });

    return () => unsubscribe();
  }, []);

  // Hash listener for #parth! codeword
  useEffect(() => {
    const handleHashChange = () => {
      const hash = decodeURIComponent(window.location.hash);
      if (hash === '#parth!' || window.location.hash === '#parth!') {
        window.history.replaceState(null, '', window.location.pathname);
        setIsAdminOpen(true);
      }
    };

    const initialHash = decodeURIComponent(window.location.hash);
    if (initialHash === '#parth!' || window.location.hash === '#parth!') {
      window.history.replaceState(null, '', window.location.pathname);
      setIsAdminOpen(true);
    }

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    try {
      await signInWithEmailAndPassword(auth, emailInput, passwordInput);
      setIsAuthenticated(true);
      setViewMode('admin');
      setIsAdminOpen(false);
      setEmailInput('');
      setPasswordInput('');
    } catch (error) {
      alert('Invalid admin credentials: ' + (error.message || 'Please check your email and password.'));
    }
  };

  const handleLogout = async () => {
    try {
      if (auth) {
        await signOut(auth);
      }
    } catch (err) {
      console.error("Sign out error:", err);
    } finally {
      setCurrentUser(null);
      setIsAuthenticated(false);
      setIsAdminOpen(false);
      setViewMode('viewer');
      setPasswordInput('');
      setEmailInput('');
      window.history.replaceState(null, '', window.location.pathname);
    }
  };

  const selectedYear = Math.ceil(selectedSemester / 2);
  const yearSemesters = [selectedYear * 2 - 1, selectedYear * 2];

  const handleYearSelect = (year) => {
    const isSecondHalf = selectedSemester % 2 === 0;
    setSelectedSemester(isSecondHalf ? year * 2 : year * 2 - 1);
  };

  const currentBranchSubjects = subjects.filter(s => s.branchId === selectedBranch && getSemester(s) === selectedSemester);
  const currentSubjectIndex = currentBranchSubjects.findIndex(s => s.id === selectedSubject);
  const currentSubjectData = currentSubjectIndex >= 0 ? currentBranchSubjects[currentSubjectIndex] : undefined;
  const activeSubjectColor = getSubjectColor(currentSubjectIndex >= 0 ? currentSubjectIndex : 0);

  // Backwards-compatible resource matching
  const subjectIds = new Set(subjects.map(s => s.id));
  const activeSubjectResources = resources.filter(r => {
    if (r.subjectId === selectedSubject) return true;
    if (!currentSubjectData) return false;
    if (r.subjectId && subjectIds.has(r.subjectId)) return false;
    const resBranch = r.branchId || 'EIC';
    return (
      resBranch === selectedBranch &&
      getSemester(currentSubjectData) === 3 &&
      (r.subjectName === currentSubjectData.name || r.subjectId === currentSubjectData.name.toLowerCase())
    );
  });
  const subjectFiles = activeSubjectResources.filter(r => r.category === 'files');
  const subjectTutorials = activeSubjectResources.filter(r => r.category === 'tutorials');

  const filteredDisplayItems = (activeTab === 'files' ? subjectFiles : subjectTutorials).filter(item =>
    item.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (item.description && item.description.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const glideRackTo = (targetLeft) => {
    const el = rackRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const clampedTarget = Math.max(0, Math.min(maxScroll, targetLeft));
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      cancelRackGlide();
      el.scrollLeft = clampedTarget;
      return;
    }

    const anim = rackAnimRef.current;
    if (anim.rafId !== null) {
      cancelAnimationFrame(anim.rafId);
    }

    const startLeft = el.scrollLeft;
    const distance = clampedTarget - startLeft;
    if (Math.abs(distance) < 0.5) {
      el.scrollLeft = clampedTarget;
      anim.rafId = null;
      anim.targetLeft = null;
      delete el.dataset.gliding;
      return;
    }

    el.dataset.gliding = 'true';
    anim.targetLeft = clampedTarget;
    const duration = 450;
    const startTime = performance.now();

    const step = (now) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3.5);
      el.scrollLeft = startLeft + distance * eased;
      if (t < 1) {
        anim.rafId = requestAnimationFrame(step);
      } else {
        el.scrollLeft = clampedTarget;
        anim.rafId = null;
        anim.targetLeft = null;
        delete el.dataset.gliding;
      }
    };

    anim.rafId = requestAnimationFrame(step);
  };

  const scrollRack = (direction) => {
    const el = rackRef.current;
    if (!el) return;
    const firstCard = el.querySelector('.desk-hang');
    const style = getComputedStyle(el);
    const gap = parseFloat(style.columnGap || style.gap) || 24;
    const cardStep = firstCard ? firstCard.offsetWidth + gap : 256;
    const anim = rackAnimRef.current;
    const baseLeft = anim.rafId !== null && anim.targetLeft !== null ? anim.targetLeft : el.scrollLeft;
    glideRackTo(baseLeft + direction * cardStep);
  };

  const handleRackKeyDown = (e) => {
    const el = rackRef.current;
    if (!el) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      scrollRack(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      scrollRack(1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      glideRackTo(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      glideRackTo(el.scrollWidth);
    }
  };

  return (
    <div
      className="min-h-screen bg-[var(--bg-page)] text-[var(--text-main)] selection:bg-[var(--accent)] selection:text-[var(--accent-text)]"
      style={{ '--n': activeSubjectColor }}
    >
      {/* Header */}
      <header className="desk-header">
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="desk-brand"
        >
          <b className="desk-brand-title">Padhle Ladle</b>
        </button>

        {viewMode === 'viewer' && (
          <div className="desk-selectors">
            <div className="desk-chip-select-wrap">
              <select
                aria-label="Select Branch"
                value={selectedBranch}
                onChange={(e) => {
                  setSelectedBranch(e.target.value);
                  playPop(420, muted);
                }}
                className="desk-chip desk-chip-select"
              >
                {[...branches]
                  .sort((a, b) => {
                    if (a.branchCode === 'EIC') return -1;
                    if (b.branchCode === 'EIC') return 1;
                    return a.branchCode.localeCompare(b.branchCode);
                  })
                  .map(branch => (
                    <option key={branch.id || branch.branchCode} value={branch.branchCode}>
                      {branch.branchCode}
                    </option>
                  ))}
              </select>
              <ChevronDown className="desk-chip-chevron" aria-hidden="true" />
            </div>

            <div className="desk-chip-select-wrap">
              <select
                aria-label="Select Year"
                value={selectedYear}
                onChange={(e) => {
                  handleYearSelect(Number(e.target.value));
                  playPop(420, muted);
                }}
                className="desk-chip desk-chip-select"
              >
                {[1, 2, 3, 4].map(year => (
                  <option key={year} value={year}>
                    Year {year}
                  </option>
                ))}
              </select>
              <ChevronDown className="desk-chip-chevron" aria-hidden="true" />
            </div>

            <div className="desk-chip-select-wrap">
              <select
                aria-label="Select Semester"
                value={selectedSemester}
                onChange={(e) => {
                  setSelectedSemester(Number(e.target.value));
                  playPop(420, muted);
                }}
                className="desk-chip desk-chip-select"
              >
                {yearSemesters.map(sem => (
                  <option key={sem} value={sem}>
                    Semester {sem}
                  </option>
                ))}
              </select>
              <ChevronDown className="desk-chip-chevron" aria-hidden="true" />
            </div>
          </div>
        )}

        <div className="desk-header-actions">
          {/* Bookmarks Drawer Toggle */}
          <button
            type="button"
            onClick={() => {
              setIsBookmarkDrawerOpen(true);
              playPop(380, muted);
            }}
            className="desk-icon-chip"
            title="Saved Bookmarks"
            aria-label={`Saved Bookmarks (${bookmarks.length})`}
          >
            <Bookmark className="w-5 h-5" aria-hidden="true" />
            {bookmarks.length > 0 && (
              <span className="desk-icon-badge">{bookmarks.length}</span>
            )}
          </button>

          {/* Mute Toggle */}
          <button
            type="button"
            onClick={() => {
              const nextMuted = !muted;
              setMuted(nextMuted);
              playPop(420, nextMuted);
            }}
            className="desk-icon-chip"
            aria-pressed={muted}
            title={muted ? 'Sound off' : 'Sound on'}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
          >
            {muted ? (
              <VolumeX className="w-5 h-5 text-[var(--text-muted)]" aria-hidden="true" />
            ) : (
              <Volume2 className="w-5 h-5" aria-hidden="true" />
            )}
          </button>

          {/* Dark / Light Toggle */}
          <button
            type="button"
            onClick={() => {
              setDarkMode(!darkMode);
              playPop(480, muted);
            }}
            className={`desk-icon-chip ${darkMode ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}`}
            title="Toggle theme"
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {darkMode ? <Sun className="w-5 h-5" aria-hidden="true" /> : <Moon className="w-5 h-5" aria-hidden="true" />}
          </button>

          {viewMode === 'admin' && (
            <button
              type="button"
              onClick={handleLogout}
              className="desk-chip bg-[var(--accent)] text-[var(--accent-text)] border-[var(--accent)] ml-1"
            >
              Log Out &amp; Exit
            </button>
          )}
        </div>
      </header>

      <main className="desk-main">
        {viewMode === 'viewer' ? (
          loading ? (
            <div className="rounded-[20px] border p-10 sm:p-16 text-center max-w-xl mx-auto bg-[var(--bg-card)] border-[var(--border-color)]">
              <div className="w-10 h-10 border-4 border-[var(--border-color)] border-t-[var(--accent)] rounded-full animate-spin mx-auto mb-4" />
              <p className="text-[15px] font-medium text-[var(--text-muted)]">
                Loading subjects...
              </p>
            </div>
          ) : loadError && !hasData ? (
            <div className="rounded-[20px] border p-10 sm:p-16 text-center max-w-xl mx-auto bg-[var(--bg-card)] border-[var(--border-color)]">
              <p className="text-[15px] mb-5 text-[var(--text-muted)]">
                Couldn't load. Check your internet and try again.
              </p>
              <button
                type="button"
                onClick={fetchData}
                className="desk-chip px-6 bg-[var(--accent)] text-[var(--accent-text)] border-[var(--accent)]"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              {loadError && hasData && (
                <div className="mb-4 px-4 py-2.5 rounded-full border flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-card)] border-[var(--border-color)] text-[14px] text-[var(--text-muted)]">
                  <span>Couldn't refresh. Showing saved files.</span>
                  <button
                    type="button"
                    onClick={fetchData}
                    className="font-bold text-[var(--accent)] hover:underline"
                  >
                    Retry
                  </button>
                </div>
              )}

              {currentBranchSubjects.length === 0 ? (
                <div className="rounded-[20px] border p-10 sm:p-16 text-center max-w-xl mx-auto bg-[var(--bg-card)] border-[var(--border-color)]">
                  <div className="w-14 h-14 bg-[var(--bg-page)] border border-[var(--border-color)] text-[var(--accent)] rounded-full flex items-center justify-center mx-auto mb-4">
                    <Clock className="w-7 h-7" aria-hidden="true" />
                  </div>
                  <h3 className="text-[26px] font-bold tracking-tight mb-2">Coming Soon</h3>
                  <p className="text-[15px] text-[var(--text-muted)]">
                    No subjects added for {selectedBranch} Semester {selectedSemester} yet.
                  </p>
                </div>
              ) : (
                <div className={`desk-grid ${loadError && hasData ? 'has-banner' : ''}`}>
                  {/* Left: Card Wallet */}
                  <Wallet
                    subjects={currentBranchSubjects}
                    selectedSubject={selectedSubject}
                    currentSubjectName={currentSubjectData?.name}
                    isOpen={isWalletOpen}
                    onToggleOpen={() => {
                      setIsWalletOpen(prev => !prev);
                      playPop(300, muted);
                    }}
                    onSelectSubject={(id) => {
                      setSelectedSubject(id);
                      setIsWalletOpen(false);
                      playPop(520, muted);
                    }}
                  />

                  {/* Right: Title, View Switch, Arrows, Controls, Rack / List */}
                  <section className={`desk-stage ${currentView === 'list' ? 'as-list' : ''}`}>
                    <div className="desk-top">
                      <h1 className="desk-top-title">
                        {currentSubjectData ? currentSubjectData.name : 'Select a Subject'}
                      </h1>
                      <div className="desk-switch" role="group" aria-label="View">
                        <button
                          type="button"
                          aria-pressed={currentView === 'rack'}
                          onClick={() => {
                            setCurrentView('rack');
                            playPop(340, muted);
                          }}
                        >
                          Rack
                        </button>
                        <button
                          type="button"
                          aria-pressed={currentView === 'list'}
                          onClick={() => {
                            setCurrentView('list');
                            playPop(460, muted);
                          }}
                        >
                          List
                        </button>
                      </div>
                      <button
                        type="button"
                        className="desk-arrow"
                        aria-label="Previous files"
                        onClick={() => {
                          scrollRack(-1);
                          playPop(330, muted);
                        }}
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        className="desk-arrow"
                        aria-label="Next files"
                        onClick={() => {
                          scrollRack(1);
                          playPop(450, muted);
                        }}
                      >
                        →
                      </button>
                    </div>

                    <div className="desk-controls">
                      <div className="desk-tabs" role="group" aria-label="Material type">
                        <button
                          type="button"
                          aria-pressed={activeTab === 'files'}
                          onClick={() => {
                            setActiveTab('files');
                            playPop(400, muted);
                          }}
                          className="desk-tab"
                        >
                          Notes ({subjectFiles.length})
                        </button>
                        <button
                          type="button"
                          aria-pressed={activeTab === 'tutorials'}
                          onClick={() => {
                            setActiveTab('tutorials');
                            playPop(400, muted);
                          }}
                          className="desk-tab"
                        >
                          Sheets ({subjectTutorials.length})
                        </button>
                      </div>

                      <div className="desk-search-wrap">
                        <Search className="desk-search-icon" aria-hidden="true" />
                        <input
                          type="text"
                          aria-label={`Search in ${currentSubjectData ? currentSubjectData.name : 'subject'}`}
                          placeholder={`Search in ${currentSubjectData ? currentSubjectData.name : ''}...`}
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="desk-search-input"
                        />
                      </div>

                      {filteredDisplayItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            playPop(420, muted);
                            handleDownloadAll(filteredDisplayItems);
                          }}
                          className="desk-chip desk-download-tab"
                          title="Download all items shown in this tab"
                        >
                          <ArrowDownToLine className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="hidden sm:inline">Download Tab</span>
                        </button>
                      )}
                    </div>

                    <Rack
                      items={filteredDisplayItems}
                      subjectName={currentSubjectData?.name}
                      bookmarks={bookmarks}
                      rackRef={rackRef}
                      rackAnimKey={`${selectedBranch}|${selectedSemester}|${selectedSubject}|${activeTab}|${currentView}`}
                      onPreview={(item) => {
                        setPreviewItem(item);
                        playPop(360, muted);
                      }}
                      onToggleBookmark={toggleBookmark}
                      onDownload={() => playPop(420, muted)}
                      onRackKeyDown={handleRackKeyDown}
                      onCancelGlide={cancelRackGlide}
                    />
                  </section>
                </div>
              )}
            </>
          )
        ) : (
          <Suspense
            fallback={
              <div className="rounded-[20px] border p-10 sm:p-16 text-center max-w-xl mx-auto bg-[var(--bg-card)] border-[var(--border-color)]">
                <div className="w-10 h-10 border-4 border-[var(--border-color)] border-t-[var(--accent)] rounded-full animate-spin mx-auto mb-4" />
                <p className="text-[15px] font-medium text-[var(--text-muted)]">
                  Loading admin panel...
                </p>
              </div>
            }
          >
            <AdminSuite
              resources={resources}
              subjects={subjects}
              branches={branches}
              darkMode={darkMode}
              onDataChange={fetchData}
            />
          </Suspense>
        )}
      </main>

      {/* Bookmarks Drawer */}
      {isBookmarkDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/55"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setIsBookmarkDrawerOpen(false);
              playPop(260, muted);
            }
          }}
        >
          <div className="w-full max-w-md h-full p-5 sm:p-6 flex flex-col justify-between bg-[var(--bg-card)] text-[var(--text-main)] border-l border-[var(--border-color)]">
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="flex items-center justify-between pb-4 border-b border-[var(--border-color)] mb-4 shrink-0">
                <div className="flex items-center space-x-2.5">
                  <Bookmark className="w-5 h-5 text-[var(--accent)] shrink-0" aria-hidden="true" />
                  <h3 className="font-bold text-[24px]">Bookmarks ({bookmarks.length})</h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsBookmarkDrawerOpen(false);
                    playPop(260, muted);
                  }}
                  aria-label="Close bookmarks"
                  className="desk-icon-chip"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              {bookmarks.length === 0 ? (
                <div className="text-center py-16 text-[var(--text-muted)]">
                  <Star className="w-8 h-8 mx-auto mb-2 opacity-30" aria-hidden="true" />
                  <p className="text-[15px]">No bookmarks saved yet.</p>
                  <p className="text-[13px] mt-1">Star items in subjects to access them quickly here.</p>
                </div>
              ) : (
                <div className="space-y-3 overflow-y-auto pr-1 flex-1">
                  {bookmarks.map((b) => (
                    <div
                      key={b.id}
                      className="p-3.5 rounded-[14px] border flex items-center justify-between gap-2 bg-[var(--bg-page)] border-[var(--border-color)]"
                    >
                      <div className="pr-2 min-w-0">
                        <p className="text-[16px] font-bold truncate">{b.title}</p>
                        <p className="text-[13px] text-[var(--text-muted)] mt-0.5 truncate">{b.subjectName || 'Study Material'}</p>
                      </div>
                      <div className="flex items-center space-x-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewItem(b);
                            setIsBookmarkDrawerOpen(false);
                            playPop(360, muted);
                          }}
                          className="desk-icon-chip"
                          title="Preview"
                          aria-label={`Preview ${b.title}`}
                        >
                          <Eye className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                        </button>
                        <a
                          href={b.downloadUrl || b.url}
                          download
                          className="desk-icon-chip text-[var(--accent)]"
                          title="Download"
                          aria-label={`Download ${b.title}`}
                        >
                          <Download className="w-4 h-4" aria-hidden="true" />
                        </a>
                        <button
                          type="button"
                          onClick={() => toggleBookmark(b)}
                          className="desk-icon-chip text-[var(--text-muted)] hover:text-[#ff3b30]"
                          title="Remove"
                          aria-label={`Remove bookmark for ${b.title}`}
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {bookmarks.length > 0 && (
              <button
                type="button"
                onClick={() => handleDownloadAll(bookmarks)}
                className="w-full min-h-[44px] mt-4 bg-[var(--accent)] text-[var(--accent-text)] hover:opacity-90 py-3 rounded-full text-[15px] font-bold flex items-center justify-center space-x-2 transition shrink-0"
              >
                <Download className="w-5 h-5" aria-hidden="true" />
                <span>Download All Saved Bookmarks</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* In-Browser Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 bg-black/65 flex items-center justify-center z-50 p-4 md:p-8"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setPreviewItem(null);
              playPop(260, muted);
            }
          }}
        >
          <div className="desk-dialog-pop border rounded-[16px] w-full max-w-5xl h-[85vh] flex flex-col overflow-hidden relative bg-[var(--bg-card)] border-[var(--border-color)]">
            <div className="px-4 sm:px-6 py-4 border-b flex items-center justify-between gap-3 bg-[var(--bg-page)] border-[var(--border-color)]">
              <div className="min-w-0">
                <h3 className="text-[18px] font-bold truncate">{previewItem.title}</h3>
                <p className="text-[13px] text-[var(--text-muted)]">In-browser document preview mode</p>
              </div>
              <div className="flex items-center space-x-2 shrink-0">
                <a
                  href={previewItem.downloadUrl || previewItem.url}
                  download
                  className="desk-chip bg-[var(--accent)] text-[var(--accent-text)] border-[var(--accent)]"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Download</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewItem(null);
                    playPop(260, muted);
                  }}
                  aria-label="Close preview"
                  className="desk-icon-chip"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-[var(--bg-page)] flex items-center justify-center p-4">
              <iframe
                src={previewItem.previewUrl || previewItem.url}
                title={previewItem.title}
                className="w-full h-full rounded-[10px] border border-[var(--border-color)] bg-white"
              />
            </div>
          </div>
        </div>
      )}

      {/* Admin Auth Modal */}
      {isAdminOpen && (
        <div className="fixed inset-0 bg-black/55 flex items-center justify-center z-50 p-4">
          <div className="desk-dialog-pop border rounded-[20px] p-6 sm:p-8 max-w-md w-full relative bg-[var(--bg-card)] border-[var(--border-color)]">
            <button
              type="button"
              onClick={() => setIsAdminOpen(false)}
              aria-label="Close admin login"
              className="desk-icon-chip absolute top-4 right-4"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="text-center mb-6 pt-2">
              <div className="w-12 h-12 bg-[var(--bg-page)] border border-[var(--border-color)] text-[var(--accent)] rounded-full flex items-center justify-center mx-auto mb-3">
                <Lock className="w-6 h-6" aria-hidden="true" />
              </div>
              <h3 className="font-bold text-[26px] tracking-tight">Admin Authorization</h3>
              <p className="text-[14px] text-[var(--text-muted)] mt-1">Sign in with Firebase Admin credentials.</p>
            </div>
            <form onSubmit={handleLogin} className="space-y-4">
              <input
                type="email"
                placeholder="Admin Email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                className="w-full min-h-[44px] border rounded-full px-4 py-2.5 text-[15px] focus:outline-none focus:border-[var(--focus-ring)] transition bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)] placeholder:text-[var(--text-muted)]"
                autoFocus
                required
              />
              <input
                type="password"
                placeholder="Password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="w-full min-h-[44px] border rounded-full px-4 py-2.5 text-[15px] focus:outline-none focus:border-[var(--focus-ring)] transition bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)] placeholder:text-[var(--text-muted)]"
                required
              />
              <button
                type="submit"
                className="w-full min-h-[44px] bg-[var(--accent)] text-[var(--accent-text)] hover:opacity-90 font-bold py-3 rounded-full text-[15px] transition"
              >
                Sign In to Admin
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
