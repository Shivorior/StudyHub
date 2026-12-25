import React, { useState, useEffect, useRef } from 'react';
import { 
  Lock, X, Upload, FileText, Download, Eye, ChevronRight, ChevronDown, Clock, 
  Search, Trash2, Edit3, PlusCircle, BookOpen, GitBranch, Moon, Sun, 
  Bookmark, Star, ArrowDownToLine, Sparkles, Menu 
} from 'lucide-react';
import { db, auth } from './firebase';
import { 
  collection, 
  addDoc, 
  getDocsFromServer, 
  deleteDoc, 
  updateDoc, 
  doc 
} from 'firebase/firestore';
import { signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'firebase/auth';

const SEED_BRANCHES = [
  { branchCode: 'EIC', name: 'Electronics Instrumentation & Control (EIC)' },
  { branchCode: 'CSE', name: 'Computer Science & Engineering (CSE)' },
  { branchCode: 'ECE', name: 'Electronics & Communication (ECE)' },
  { branchCode: 'MECH', name: 'Mechanical Engineering (MECH)' },
  { branchCode: 'CIVIL', name: 'Civil Engineering (CIVIL)' }
];

const INITIAL_EIC_SUBJECTS = [
  "Analog Devices and Circuits",
  "Mathematics for Signals",
  "Digital Electronics",
  "Measurement Science and Techniques",
  "EDP (Buggy)",
  "Data Structures & Algorithms",
  "Mathematics & Linear Algebra",
  "Physics for Engineers",
  "Operating Systems & Architecture",
  "Machine Learning & Neural Nets",
  "Full-Stack Web Development",
  "Aptitude Skills",
  "Environmental Science (EVS)",
  "Control Systems Engineering",
  "Microprocessors & Microcontrollers",
  "Transducers & Sensors"
];

const YEAR_LABELS = ['First Year', 'Second Year', 'Third Year', 'Fourth Year'];

const getSemester = (s) => s.semester ?? (s.branchId === 'EIC' ? 3 : null);

// Helper: Timeout wrapper to prevent eternal hanging on network drops
const withTimeout = (promise, ms = 10000) => {
  return Promise.race([
    promise,
    new Promise((_, reject) => 
      setTimeout(() => reject(new Error('Database request timed out. Please check your internet or Firebase rules.')), ms)
    )
  ]);
};

export function parseDriveLink(inputUrl) {
  if (!inputUrl) return { downloadUrl: '#', previewUrl: '#' };
  const match = inputUrl.match(/\/d\/([a-zA-Z0-9_-]+)/) || inputUrl.match(/id=([a-zA-Z0-9_-]+)/);
  if (match && match[1]) {
    const fileId = match[1];
    return {
      downloadUrl: `https://drive.usercontent.google.com/download?id=${fileId}&export=download`,
      previewUrl: `https://drive.google.com/file/d/${fileId}/preview`
    };
  }
  return { downloadUrl: inputUrl, previewUrl: inputUrl };
}

export default function App() {
  const [resources, setResources] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [currentUser, setCurrentUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [viewMode, setViewMode] = useState('viewer'); 

  // Feature 1: Dark Mode
  const [darkMode, setDarkMode] = useState(() => {
    return (localStorage.getItem('padhleladle_theme') || localStorage.getItem('flowstate_theme') || localStorage.getItem('studyhub_theme')) === 'dark';
  });

  // Feature 2: Bookmarks / Favorites Drawer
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
  const [selectedSubject, setSelectedSubject] = useState('');
  const [isSubjectDrawerOpen, setIsSubjectDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('files');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewItem, setPreviewItem] = useState(null);

  const subjectBtnRef = useRef(null);
  const subjectDrawerRef = useRef(null);
  const wasSubjectDrawerOpen = useRef(false);

  useEffect(() => {
    if (isSubjectDrawerOpen) {
      wasSubjectDrawerOpen.current = true;
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      subjectDrawerRef.current?.focus();

      const handleKeyDown = (e) => {
        if (e.key === 'Escape') {
          setIsSubjectDrawerOpen(false);
        }
      };
      window.addEventListener('keydown', handleKeyDown);

      return () => {
        document.body.style.overflow = prevOverflow;
        window.removeEventListener('keydown', handleKeyDown);
      };
    } else if (wasSubjectDrawerOpen.current) {
      wasSubjectDrawerOpen.current = false;
      subjectBtnRef.current?.focus();
    }
  }, [isSubjectDrawerOpen]);

  useEffect(() => {
    localStorage.setItem('padhleladle_theme', darkMode ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    localStorage.setItem('padhleladle_branch', selectedBranch);
  }, [selectedBranch]);

  useEffect(() => {
    localStorage.setItem('padhleladle_semester', String(selectedSemester));
  }, [selectedSemester]);

  const toggleBookmark = (item) => {
    setBookmarks(prev => {
      const exists = prev.some(b => b.id === item.id);
      const updated = exists ? prev.filter(b => b.id !== item.id) : [...prev, item];
      localStorage.setItem('padhleladle_bookmarks', JSON.stringify(updated));
      return updated;
    });
  };

  // Feature 3: Download All Current Tab Items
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
        }, index * 400); // Stagger requests to avoid browser popup blockers
      });
    }
  };

  const fetchData = async () => {
    try {
      setLoading(true);
      setLoadError(false);
      const [resSnap, subjSnap, branchSnap] = await Promise.all([
        withTimeout(getDocsFromServer(collection(db, 'resources'))),
        withTimeout(getDocsFromServer(collection(db, 'subjects'))),
        withTimeout(getDocsFromServer(collection(db, 'branches')))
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
    if (branchSubjs.length > 0) {
      setSelectedSubject(branchSubjs[0].id);
    } else {
      setSelectedSubject('');
    }
    setSearchQuery('');
  }, [selectedBranch, selectedSemester, subjects]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      if (user) {
        setIsAuthenticated(true);
        // Only jump directly to admin if the secret hash is explicitly present in the URL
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
        // Clean the URL bar so the secret codeword disappears immediately
        window.history.replaceState(null, '', window.location.pathname);
        // Open the login prompt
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
      // CRITICAL: Reset both flags so the modal asks for credentials every time
      setCurrentUser(null);
      setIsAuthenticated(false);
      setIsAdminOpen(false);
      setViewMode('viewer');
      setPasswordInput('');
      setEmailInput('');
      // Clean the URL address bar completely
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
  const currentSubjectData = currentBranchSubjects.find(s => s.id === selectedSubject);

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

  return (
    <div className="min-h-screen font-sans transition-colors duration-200 bg-[var(--bg-page)] text-[var(--text-main)] selection:bg-[var(--accent)] selection:text-[var(--accent-text)]">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b px-3 py-3 sm:px-6 lg:px-8 lg:py-4 flex flex-wrap justify-between items-center gap-x-3 gap-y-2.5 transition-colors bg-[var(--bg-card)] border-[var(--border-color)]">
        <button 
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} 
          className="order-1 shrink-0 flex items-center space-x-3 text-left group focus:outline-none min-h-[44px]"
        >
          <div className="w-11 h-11 rounded-full flex items-center justify-center font-bold text-base transition-colors bg-[var(--text-main)] text-[var(--bg-card)] group-hover:bg-[var(--accent)] group-hover:text-[var(--accent-text)] shrink-0">
            PL
          </div>
          <div>
            <h1 className="text-[20px] lg:text-[24px] leading-tight font-semibold font-paper-serif tracking-tight transition-colors group-hover:text-[var(--accent)]">
              Padhle Ladle
            </h1>
            <p className="text-[13px] lg:text-[15px] text-[var(--text-muted)]">{YEAR_LABELS[selectedYear - 1]} Engineering</p>
          </div>
        </button>

        {viewMode === 'viewer' && (
          <div className="order-3 w-full lg:order-2 lg:w-auto flex flex-wrap justify-center items-center gap-2">
            <div className="relative max-w-full">
              <select
                aria-label="Select Branch"
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                className="appearance-none min-h-[44px] pl-3.5 pr-9 py-2 sm:pl-4 sm:pr-10 rounded-md text-[16px] font-medium transition border focus:outline-none focus:border-[var(--accent)] cursor-pointer max-w-full bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)]"
              >
                {[...branches]
                  .sort((a, b) => {
                    if (a.branchCode === 'EIC') return -1;
                    if (b.branchCode === 'EIC') return 1;
                    return a.branchCode.localeCompare(b.branchCode);
                  })
                  .map(branch => (
                    <option
                      key={branch.id || branch.branchCode}
                      value={branch.branchCode}
                      className="bg-[var(--bg-card)] text-[var(--text-main)]"
                    >
                      {branch.branchCode}
                    </option>
                  ))}
              </select>
              <ChevronDown className="w-5 h-5 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            </div>

            <div className="relative max-w-full">
              <select
                aria-label="Select Year"
                value={selectedYear}
                onChange={(e) => handleYearSelect(Number(e.target.value))}
                className="appearance-none min-h-[44px] pl-3.5 pr-9 py-2 sm:pl-4 sm:pr-10 rounded-md text-[16px] font-medium transition border focus:outline-none focus:border-[var(--accent)] cursor-pointer max-w-full bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)]"
              >
                {[1, 2, 3, 4].map(year => (
                  <option
                    key={year}
                    value={year}
                    className="bg-[var(--bg-card)] text-[var(--text-main)]"
                  >
                    Year {year}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-5 h-5 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            </div>

            <div className="relative max-w-full">
              <select
                aria-label="Select Semester"
                value={selectedSemester}
                onChange={(e) => setSelectedSemester(Number(e.target.value))}
                className="appearance-none min-h-[44px] pl-3.5 pr-9 py-2 sm:pl-4 sm:pr-10 rounded-md text-[16px] font-medium transition border focus:outline-none focus:border-[var(--accent)] cursor-pointer max-w-full bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)]"
              >
                {yearSemesters.map(sem => (
                  <option
                    key={sem}
                    value={sem}
                    className="bg-[var(--bg-card)] text-[var(--text-main)]"
                  >
                    Semester {sem}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-5 h-5 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            </div>
          </div>
        )}

        <div className="order-2 lg:order-3 flex items-center space-x-2 sm:space-x-2.5 shrink-0">
          {/* Favorites Drawer Toggle */}
          <button
            onClick={() => setIsBookmarkDrawerOpen(true)}
            className="min-w-[44px] min-h-[44px] p-2.5 rounded-md border transition relative flex items-center justify-center bg-[var(--bg-page)] border-[var(--border-color)] hover:border-[var(--accent)] text-[var(--text-main)]"
            title="Saved Bookmarks"
          >
            <Bookmark className="w-5 h-5" />
            {bookmarks.length > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 bg-[var(--accent)] text-[var(--accent-text)] rounded-full text-[12px] font-bold flex items-center justify-center">
                {bookmarks.length}
              </span>
            )}
          </button>

          {/* Dark / Light Toggle */}
          <button
            onClick={() => setDarkMode(!darkMode)}
            className={`min-w-[44px] min-h-[44px] p-2.5 rounded-md border transition flex items-center justify-center bg-[var(--bg-page)] border-[var(--border-color)] hover:border-[var(--accent)] ${
              darkMode ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
            }`}
            title="Toggle theme"
          >
            {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>

          {viewMode === 'admin' && (
            <button 
              onClick={handleLogout}
              className="min-h-[44px] text-[16px] font-medium bg-[var(--accent)] text-[var(--accent-text)] hover:opacity-90 px-4 py-2 rounded-md transition ml-1"
            >
              Log Out & Exit
            </button>
          )}
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
        {viewMode === 'viewer' ? (
          <div>
            {loading ? (
              <div className="border rounded-md p-10 sm:p-16 text-center max-w-xl mx-auto bg-[var(--bg-card)] border-[var(--border-color)]">
                <div className="w-10 h-10 border-4 border-[var(--border-color)] border-t-[var(--accent)] rounded-full animate-spin mx-auto mb-4" />
                <p className="text-[14px] lg:text-[15px] font-medium text-[var(--text-muted)]">
                  Loading subjects...
                </p>
              </div>
            ) : loadError ? (
              <div className="border rounded-md p-10 sm:p-16 text-center max-w-xl mx-auto bg-[var(--bg-card)] border-[var(--border-color)]">
                <p className="text-[14px] lg:text-[15px] mb-5 text-[var(--text-muted)]">
                  Couldn't load. Check your internet and try again.
                </p>
                <button
                  onClick={fetchData}
                  className="min-h-[44px] px-6 py-2.5 bg-[var(--accent)] text-[var(--accent-text)] hover:opacity-90 text-[16px] font-medium rounded-md transition"
                >
                  Retry
                </button>
              </div>
            ) : currentBranchSubjects.length === 0 ? (
              <div className="border rounded-md p-10 sm:p-16 text-center max-w-xl mx-auto bg-[var(--bg-card)] border-[var(--border-color)]">
                <div className="w-14 h-14 bg-[var(--bg-page)] border border-[var(--border-color)] text-[var(--accent)] rounded-md flex items-center justify-center mx-auto mb-4">
                  <Clock className="w-7 h-7" />
                </div>
                <h3 className="text-[24px] lg:text-[30px] font-semibold font-paper-serif tracking-tight mb-2">Coming Soon</h3>
                <p className="text-[14px] lg:text-[15px] text-[var(--text-muted)]">
                  No subjects added for {selectedBranch} Semester {selectedSemester} yet.
                </p>
              </div>
            ) : (
              <div className="max-w-5xl mx-auto">
                {/* Subject Drawer Trigger */}
                <div className="mb-5">
                  <button
                    ref={subjectBtnRef}
                    type="button"
                    onClick={() => setIsSubjectDrawerOpen(true)}
                    aria-expanded={isSubjectDrawerOpen}
                    aria-haspopup="dialog"
                    className="inline-flex items-center space-x-2.5 max-w-full min-h-[44px] px-4 py-2 rounded-md text-[16px] font-medium border transition bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)] hover:border-[var(--accent)]"
                  >
                    <Menu className="w-5 h-5 shrink-0 text-[var(--accent)]" />
                    <span className="truncate font-paper-serif">{currentSubjectData ? currentSubjectData.name : 'Select Subject'}</span>
                    <ChevronDown className="w-5 h-5 shrink-0 text-[var(--text-muted)]" />
                  </button>
                </div>

                {/* Content Viewer */}
                <div className="border rounded-md p-5 sm:p-8 bg-[var(--bg-card)] border-[var(--border-color)]">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-6 border-b border-[var(--border-color)]">
                    <div className="min-w-0">
                      <h3 className="text-[24px] lg:text-[30px] leading-tight font-semibold font-paper-serif tracking-tight break-words">{currentSubjectData ? currentSubjectData.name : 'Select a Subject'}</h3>
                      <p className="text-[14px] lg:text-[15px] text-[var(--text-muted)] mt-1.5">Preview items in-browser or download them instantly.</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      {/* Download All Action */}
                      {filteredDisplayItems.length > 0 && (
                        <button
                          onClick={() => handleDownloadAll(filteredDisplayItems)}
                          className="min-h-[44px] px-4 py-2 rounded-md text-[16px] font-medium border flex items-center space-x-2 transition bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)] hover:border-[var(--accent)]"
                          title="Download all items shown in this tab"
                        >
                          <ArrowDownToLine className="w-5 h-5 text-[var(--accent)] shrink-0" />
                          <span className="hidden md:inline">Download Tab</span>
                        </button>
                      )}

                      <div className="flex p-1 rounded-md border bg-[var(--bg-page)] border-[var(--border-color)]">
                        <button
                          onClick={() => setActiveTab('files')}
                          className={`min-h-[44px] px-4 py-2 rounded-md text-[16px] font-medium transition ${
                            activeTab === 'files' 
                              ? 'bg-[var(--bg-card)] text-[var(--text-main)] border border-[var(--border-color)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                          }`}
                        >
                          Notes ({subjectFiles.length})
                        </button>
                        <button
                          onClick={() => setActiveTab('tutorials')}
                          className={`min-h-[44px] px-4 py-2 rounded-md text-[16px] font-medium transition ${
                            activeTab === 'tutorials' 
                              ? 'bg-[var(--bg-card)] text-[var(--text-main)] border border-[var(--border-color)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                          }`}
                        >
                          Sheets ({subjectTutorials.length})
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="relative mb-6">
                    <Search className="w-5 h-5 text-[var(--text-muted)] absolute left-4 top-1/2 -translate-y-1/2" />
                    <input 
                      type="text"
                      placeholder={`Search in ${currentSubjectData ? currentSubjectData.name : ''}...`}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full min-h-[44px] border rounded-md pl-12 pr-4 py-3 text-[16px] focus:outline-none focus:border-[var(--accent)] transition bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)] placeholder:text-[var(--text-muted)]"
                    />
                  </div>

                  <div className="space-y-4">
                      {filteredDisplayItems.length > 0 ? (
                        filteredDisplayItems.map((item) => {
                          const isBookmarked = bookmarks.some(b => b.id === item.id);
                          return (
                            <div 
                              key={item.id} 
                              className="p-4 sm:p-5 rounded-md border transition flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[var(--bg-page)] border-[var(--border-color)]"
                            >
                              <div className="min-w-0">
                                <div className="flex items-start space-x-2.5 mb-1">
                                  <FileText className="w-5 h-5 text-[var(--accent)] shrink-0 mt-0.5" />
                                  <h4 className="text-[17px] lg:text-[18px] font-semibold font-paper-serif break-words">{item.title}</h4>
                                </div>
                                {item.description && <p className="text-[14px] lg:text-[15px] text-[var(--text-muted)] ml-7.5">{item.description}</p>}
                                {(item.size || item.instructor) && (
                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 ml-7.5 mt-2 text-[12px] lg:text-[13px] text-[var(--text-muted)]">
                                    {item.size && <span>{item.size}</span>}
                                    {item.instructor && <span>• {item.instructor}</span>}
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center space-x-2.5 shrink-0">
                                {/* Star Bookmark Button */}
                                <button
                                  onClick={() => toggleBookmark(item)}
                                  className={`min-w-[44px] min-h-[44px] p-2.5 rounded-md transition flex items-center justify-center ${
                                    isBookmarked 
                                      ? 'text-[var(--accent)] bg-[var(--bg-card)] border border-[var(--border-color)]' 
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                                  }`}
                                  title={isBookmarked ? "Remove Bookmark" : "Bookmark Resource"}
                                >
                                  <Star className={`w-5 h-5 ${isBookmarked ? 'fill-current' : ''}`} />
                                </button>

                                <button
                                  onClick={() => setPreviewItem(item)}
                                  className="min-h-[44px] px-4 py-2 text-[16px] font-medium rounded-md border transition flex items-center space-x-2 bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)] hover:border-[var(--accent)]"
                                >
                                  <Eye className="w-5 h-5 text-[var(--accent)] shrink-0" />
                                  <span>Preview</span>
                                </button>
                                
                                <a 
                                  href={item.downloadUrl || item.url} 
                                  download 
                                  className="min-w-[44px] min-h-[44px] p-2.5 text-[var(--accent)] rounded-md border transition flex items-center justify-center bg-[var(--bg-card)] border-[var(--border-color)] hover:border-[var(--accent)]" 
                                  title="Download"
                                >
                                  <Download className="w-5 h-5" />
                                </a>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <p className="text-[14px] lg:text-[15px] text-[var(--text-muted)] text-center py-10">No materials uploaded here yet.</p>
                      )}
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <AppleAdminSuite 
            resources={resources} 
            subjects={subjects}
            branches={branches}
            darkMode={darkMode}
            onDataChange={fetchData} 
          />
        )}
      </main>

      {/* Subjects Drawer */}
      {isSubjectDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end lg:items-stretch lg:justify-start bg-black/50 drawer-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsSubjectDrawerOpen(false);
          }}
        >
          <div
            ref={subjectDrawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Subjects"
            tabIndex={-1}
            className="w-full max-h-[75vh] lg:max-h-none lg:h-full lg:w-80 rounded-t-md lg:rounded-none p-5 sm:p-6 flex flex-col focus:outline-none drawer-panel bg-[var(--bg-card)] text-[var(--text-main)] border-t lg:border-t-0 lg:border-r border-[var(--border-color)]"
          >
            <div className="shrink-0 flex items-center justify-between pb-4 mb-4 border-b border-[var(--border-color)]">
              <h3 className="font-semibold font-paper-serif text-[24px] lg:text-[30px] tracking-tight">Subjects</h3>
              <button
                type="button"
                onClick={() => setIsSubjectDrawerOpen(false)}
                aria-label="Close subjects"
                className="min-w-[44px] min-h-[44px] p-2.5 rounded-md transition flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-page)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {currentBranchSubjects.map(subject => (
                <button
                  key={subject.id}
                  type="button"
                  onClick={() => {
                    setSelectedSubject(subject.id);
                    setSearchQuery('');
                    setIsSubjectDrawerOpen(false);
                  }}
                  className={`w-full min-h-[44px] text-left px-4 py-3 rounded-md text-[17px] lg:text-[18px] font-medium transition flex items-center justify-between border ${
                    selectedSubject === subject.id
                      ? 'bg-[var(--accent)] text-[var(--accent-text)] border-[var(--accent)]'
                      : 'bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)] hover:border-[var(--accent)]'
                  }`}
                >
                  <span className="truncate pr-2 font-paper-serif">{subject.name}</span>
                  <ChevronRight className={`w-5 h-5 shrink-0 ${selectedSubject === subject.id ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'}`} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Bookmarks Drawer */}
      {isBookmarkDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
          <div className="w-full max-w-md h-full p-5 sm:p-6 flex flex-col justify-between transition-transform duration-300 bg-[var(--bg-card)] text-[var(--text-main)] border-l border-[var(--border-color)]">
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="flex items-center justify-between pb-4 border-b border-[var(--border-color)] mb-4 shrink-0">
                <div className="flex items-center space-x-2.5">
                  <Bookmark className="w-5 h-5 text-[var(--accent)] shrink-0" />
                  <h3 className="font-semibold font-paper-serif text-[24px] lg:text-[30px]">Bookmarks ({bookmarks.length})</h3>
                </div>
                <button 
                  onClick={() => setIsBookmarkDrawerOpen(false)}
                  className="min-w-[44px] min-h-[44px] p-2.5 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-page)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {bookmarks.length === 0 ? (
                <div className="text-center py-16 text-[var(--text-muted)]">
                  <Star className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="text-[14px] lg:text-[15px]">No bookmarks saved yet.</p>
                  <p className="text-[12px] lg:text-[13px] mt-1">Star items in subjects to access them quickly here.</p>
                </div>
              ) : (
                <div className="space-y-3 overflow-y-auto pr-1 flex-1">
                  {bookmarks.map((b) => (
                    <div 
                      key={b.id} 
                      className="p-3.5 rounded-md border flex items-center justify-between gap-2 bg-[var(--bg-page)] border-[var(--border-color)]"
                    >
                      <div className="pr-2 min-w-0">
                        <p className="text-[17px] lg:text-[18px] font-semibold font-paper-serif truncate">{b.title}</p>
                        <p className="text-[12px] lg:text-[13px] text-[var(--text-muted)] mt-0.5 truncate">{b.subjectName || 'Study Material'}</p>
                      </div>
                      <div className="flex items-center space-x-1.5 shrink-0">
                        <button
                          onClick={() => {
                            setPreviewItem(b);
                            setIsBookmarkDrawerOpen(false);
                          }}
                          className="min-w-[44px] min-h-[44px] p-2.5 rounded-md flex items-center justify-center border bg-[var(--bg-card)] border-[var(--border-color)] hover:border-[var(--accent)]"
                          title="Preview"
                        >
                          <Eye className="w-5 h-5 text-[var(--accent)]" />
                        </button>
                        <a
                          href={b.downloadUrl || b.url}
                          download
                          className="min-w-[44px] min-h-[44px] p-2.5 rounded-md flex items-center justify-center border bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--accent)] hover:border-[var(--accent)]"
                          title="Download"
                        >
                          <Download className="w-5 h-5" />
                        </a>
                        <button
                          onClick={() => toggleBookmark(b)}
                          className="min-w-[44px] min-h-[44px] p-2.5 flex items-center justify-center text-[var(--text-muted)] hover:text-[#ff3b30] transition"
                          title="Remove"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {bookmarks.length > 0 && (
              <button
                onClick={() => handleDownloadAll(bookmarks)}
                className="w-full min-h-[44px] mt-4 bg-[var(--accent)] text-[var(--accent-text)] hover:opacity-90 py-3 rounded-md text-[16px] font-semibold flex items-center justify-center space-x-2 transition shrink-0"
              >
                <Download className="w-5 h-5" />
                <span>Download All Saved Bookmarks</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* In-Browser Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 md:p-8">
          <div className="border rounded-md w-full max-w-5xl h-[85vh] flex flex-col overflow-hidden relative bg-[var(--bg-card)] border-[var(--border-color)]">
            <div className="px-4 sm:px-6 py-4 border-b flex items-center justify-between gap-3 bg-[var(--bg-page)] border-[var(--border-color)]">
              <div className="min-w-0">
                <h3 className="text-[17px] lg:text-[18px] font-semibold font-paper-serif truncate">{previewItem.title}</h3>
                <p className="text-[12px] lg:text-[13px] text-[var(--text-muted)]">In-browser document preview mode</p>
              </div>
              <div className="flex items-center space-x-2.5 shrink-0">
                <a href={previewItem.downloadUrl || previewItem.url} download className="min-h-[44px] px-4 py-2 bg-[var(--accent)] text-[var(--accent-text)] text-[16px] font-medium rounded-md hover:opacity-90 transition flex items-center space-x-2">
                  <Download className="w-5 h-5" />
                  <span className="hidden sm:inline">Download</span>
                </a>
                <button 
                  onClick={() => setPreviewItem(null)} 
                  className="min-w-[44px] min-h-[44px] p-2.5 rounded-md border flex items-center justify-center transition bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)] hover:border-[var(--accent)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-[var(--bg-page)] flex items-center justify-center p-4">
              <iframe 
                src={previewItem.previewUrl || previewItem.url} 
                title={previewItem.title} 
                className="w-full h-full rounded-md border border-[var(--border-color)] bg-white" 
              />
            </div>
          </div>
        </div>
      )}

      {/* Admin Auth Modal */}
      {isAdminOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="border rounded-md p-6 sm:p-8 max-w-md w-full relative bg-[var(--bg-card)] border-[var(--border-color)]">
            <button 
              onClick={() => setIsAdminOpen(false)} 
              className="absolute top-4 right-4 min-w-[44px] min-h-[44px] p-2.5 rounded-md border flex items-center justify-center bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="text-center mb-6 pt-2">
              <div className="w-12 h-12 bg-[var(--bg-page)] border border-[var(--border-color)] text-[var(--accent)] rounded-md flex items-center justify-center mx-auto mb-3">
                <Lock className="w-6 h-6" />
              </div>
              <h3 className="font-semibold font-paper-serif text-[24px] lg:text-[30px] tracking-tight">Admin Authorization</h3>
              <p className="text-[14px] lg:text-[15px] text-[var(--text-muted)] mt-1">Sign in with Firebase Admin credentials.</p>
            </div>
            <form onSubmit={handleLogin} className="space-y-4">
              <input 
                type="email"
                placeholder="Admin Email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                className="w-full min-h-[44px] border rounded-md px-4 py-3 text-[16px] focus:outline-none focus:border-[var(--accent)] transition bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)] placeholder:text-[var(--text-muted)]"
                autoFocus
                required
              />
              <input 
                type="password"
                placeholder="Password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="w-full min-h-[44px] border rounded-md px-4 py-3 text-[16px] focus:outline-none focus:border-[var(--accent)] transition bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)] placeholder:text-[var(--text-muted)]"
                required
              />
              <button type="submit" className="w-full min-h-[44px] bg-[var(--accent)] text-[var(--accent-text)] hover:opacity-90 font-medium py-3 rounded-md text-[16px] transition">
                Sign In to Admin
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// Admin Management Suite
function AppleAdminSuite({ resources, subjects, branches, darkMode, onDataChange }) {
  const [adminTab, setAdminTab] = useState('upload');
  const [manageSearch, setManageSearch] = useState('');

  const [newBranchCode, setNewBranchCode] = useState('');
  const [newBranchFullName, setNewBranchFullName] = useState('');
  const [isAddingBranch, setIsAddingBranch] = useState(false);

  const [targetBranchForSubject, setTargetBranchForSubject] = useState(branches[0]?.branchCode || 'EIC');
  const [targetSemesterForSubject, setTargetSemesterForSubject] = useState(3);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [isAddingSubject, setIsAddingSubject] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);

  const [selectedBranch, setSelectedBranch] = useState(branches[0]?.branchCode || 'EIC');
  const [selectedSemester, setSelectedSemester] = useState(3);
  const [selectedSubject, setSelectedSubject] = useState('');
  const [resourceType, setResourceType] = useState('files');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructor, setInstructor] = useState('');
  const [fileSize, setFileSize] = useState('');
  const [fileUrl, setFileUrl] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [editingTarget, setEditingTarget] = useState(null);

  const branchSubjects = subjects.filter(s => s.branchId === selectedBranch && getSemester(s) === selectedSemester);

  useEffect(() => {
    if (branchSubjects.length > 0 && !branchSubjects.some(s => s.id === selectedSubject)) {
      setSelectedSubject(branchSubjects[0].id);
    } else if (branchSubjects.length === 0) {
      setSelectedSubject('');
    }
  }, [selectedBranch, selectedSemester, subjects]);

  const handleAddBranch = async (e) => {
    e.preventDefault();
    const code = newBranchCode.trim().toUpperCase();
    const name = newBranchFullName.trim();
    if (!code || !name) return alert('Please enter both branch code and name.');

    if (branches.some(b => b.branchCode === code)) {
      return alert(`Branch code "${code}" already exists.`);
    }

    try {
      setIsAddingBranch(true);
      await withTimeout(addDoc(collection(db, 'branches'), {
        branchCode: code,
        name: `${name} (${code})`,
        createdAt: Date.now()
      }));
      setNewBranchCode('');
      setNewBranchFullName('');
      alert(`Branch ${code} added!`);
      onDataChange();
    } catch (err) {
      console.error(err);
      alert('Failed to add branch: ' + err.message);
    } finally {
      setIsAddingBranch(false);
    }
  };

  const handleDeleteBranch = async (branch) => {
    if (confirm(`Delete branch "${branch.name}"?`)) {
      try {
        if (branch.id && !branch.id.startsWith('default-')) {
          await withTimeout(deleteDoc(doc(db, 'branches', branch.id)));
        } else {
          const remaining = branches.filter(b => b.branchCode !== branch.branchCode);
          for (const b of remaining) {
            await addDoc(collection(db, 'branches'), {
              branchCode: b.branchCode,
              name: b.name,
              createdAt: Date.now()
            });
          }
        }
        alert('Branch deleted!');
        onDataChange();
      } catch (err) {
        console.error(err);
        alert('Failed to delete branch: ' + err.message);
      }
    }
  };

  const handleSeedEIC = async () => {
    if (!confirm('Add the 16 standard EIC curriculum subjects to the database?')) return;
    try {
      setIsSeeding(true);
      for (const subjName of INITIAL_EIC_SUBJECTS) {
        const exists = subjects.some(
          s => s.branchId === 'EIC' && getSemester(s) === 3 && s.name.toLowerCase() === subjName.toLowerCase()
        );
        if (!exists) {
          await addDoc(collection(db, 'subjects'), {
            name: subjName,
            branchId: 'EIC',
            semester: 3,
            createdAt: Date.now()
          });
        }
      }
      alert('Standard EIC curriculum subjects added successfully!');
      onDataChange();
    } catch (err) {
      console.error(err);
      alert('Error seeding subjects: ' + err.message);
    } finally {
      setIsSeeding(false);
    }
  };

  const handleAddSubject = async (e) => {
    e.preventDefault();
    if (!newSubjectName.trim()) return alert('Please enter a subject name');

    try {
      setIsAddingSubject(true);
      await withTimeout(addDoc(collection(db, 'subjects'), {
        name: newSubjectName.trim(),
        branchId: targetBranchForSubject,
        semester: Number(targetSemesterForSubject),
        createdAt: Date.now()
      }));
      setNewSubjectName('');
      alert(`Subject added to ${targetBranchForSubject}!`);
      onDataChange();
    } catch (err) {
      console.error(err);
      alert('Failed to add subject: ' + err.message);
    } finally {
      setIsAddingSubject(false);
    }
  };

  const handleSubjectSemesterChange = async (subject, newVal) => {
    const nextSem = Number(newVal);
    if (!nextSem || nextSem === subject.semester) return;
    try {
      await withTimeout(updateDoc(doc(db, 'subjects', subject.id), { semester: nextSem }));
      onDataChange();
    } catch (err) {
      console.error(err);
      alert('Failed to update semester: ' + err.message);
    }
  };

  const handleDeleteSubject = async (subject) => {
    const subjectIds = new Set(subjects.map(s => s.id));
    const hasFiles = resources.some(r => {
      if (r.subjectId === subject.id) return true;
      if (r.subjectId && subjectIds.has(r.subjectId)) return false;
      const resBranch = r.branchId || 'EIC';
      return (
        resBranch === subject.branchId &&
        getSemester(subject) === 3 &&
        (r.subjectName === subject.name || r.subjectId === subject.name.toLowerCase())
      );
    });
    const confirmMsg = hasFiles 
      ? `Warning: "${subject.name}" contains uploaded resources. Deleting it will leave those resources inaccessible. Delete anyway?`
      : `Delete subject "${subject.name}"?`;

    if (confirm(confirmMsg)) {
      try {
        await withTimeout(deleteDoc(doc(db, 'subjects', subject.id)));
        alert('Subject deleted!');
        onDataChange();
      } catch (err) {
        console.error(err);
        alert('Failed to delete subject: ' + err.message);
      }
    }
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!selectedSubject) return alert('Please select a subject or create one first.');
    if (!title || !fileUrl) return alert('Please provide both a title and a file URL');

    try {
      setIsSubmitting(true);
      const { downloadUrl, previewUrl } = parseDriveLink(fileUrl);
      const subjectObj = subjects.find(s => s.id === selectedSubject);

      await withTimeout(addDoc(collection(db, 'resources'), {
        title,
        description,
        instructor,
        size: fileSize || 'PDF Document',
        url: fileUrl,
        downloadUrl,
        previewUrl,
        branchId: selectedBranch,
        subjectId: selectedSubject,
        subjectName: subjectObj ? subjectObj.name : 'Unknown Subject',
        category: resourceType,
        createdAt: Date.now()
      }));

      alert('Resource permanently saved to database!');
      setTitle('');
      setDescription('');
      setInstructor('');
      setFileSize('');
      setFileUrl('');
      onDataChange();
    } catch (err) {
      console.error(err);
      alert('Failed to save resource: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (resource) => {
    if (confirm(`Permanently delete "${resource.title}"?`)) {
      try {
        await withTimeout(deleteDoc(doc(db, 'resources', resource.id)));
        alert('File record deleted!');
        onDataChange();
      } catch (err) {
        console.error(err);
        alert('Failed to delete: ' + err.message);
      }
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    try {
      const { downloadUrl, previewUrl } = parseDriveLink(editingTarget.url);
      const docRef = doc(db, 'resources', editingTarget.id);

      await withTimeout(updateDoc(docRef, {
        title: editingTarget.title,
        description: editingTarget.description,
        instructor: editingTarget.instructor,
        size: editingTarget.size,
        url: editingTarget.url,
        downloadUrl,
        previewUrl
      }));

      setEditingTarget(null);
      alert('Record updated!');
      onDataChange();
    } catch (err) {
      console.error(err);
      alert('Failed to update: ' + err.message);
    }
  };

  const filteredResources = resources.filter(res => 
    res.title.toLowerCase().includes(manageSearch.toLowerCase()) ||
    res.subjectName?.toLowerCase().includes(manageSearch.toLowerCase()) ||
    (res.description && res.description.toLowerCase().includes(manageSearch.toLowerCase()))
  );

  return (
    <div className="max-w-5xl mx-auto border rounded-md p-5 sm:p-8 bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 pb-6 border-b border-[var(--border-color)]">
        <div>
          <h2 className="text-[24px] lg:text-[30px] leading-tight font-semibold font-paper-serif tracking-tight">Live Database Management</h2>
          <p className="text-[14px] lg:text-[15px] text-[var(--text-muted)] mt-1">Control branches, subjects, and study materials in real-time.</p>
        </div>

        <div className="flex p-1 rounded-md border flex-wrap gap-1 bg-[var(--bg-page)] border-[var(--border-color)]">
          <button
            onClick={() => setAdminTab('upload')}
            className={`min-h-[44px] px-3.5 py-2 rounded-md text-[16px] font-medium transition flex items-center space-x-2 ${
              adminTab === 'upload' 
                ? 'bg-[var(--bg-card)] text-[var(--text-main)] border border-[var(--border-color)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            <PlusCircle className="w-5 h-5 text-[var(--accent)] shrink-0" />
            <span>Upload</span>
          </button>
          <button
            onClick={() => setAdminTab('branches')}
            className={`min-h-[44px] px-3.5 py-2 rounded-md text-[16px] font-medium transition flex items-center space-x-2 ${
              adminTab === 'branches' 
                ? 'bg-[var(--bg-card)] text-[var(--text-main)] border border-[var(--border-color)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            <GitBranch className="w-5 h-5 text-[var(--accent)] shrink-0" />
            <span>Branches</span>
          </button>
          <button
            onClick={() => setAdminTab('subjects')}
            className={`min-h-[44px] px-3.5 py-2 rounded-md text-[16px] font-medium transition flex items-center space-x-2 ${
              adminTab === 'subjects' 
                ? 'bg-[var(--bg-card)] text-[var(--text-main)] border border-[var(--border-color)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            <BookOpen className="w-5 h-5 text-[var(--accent)] shrink-0" />
            <span>Subjects</span>
          </button>
          <button
            onClick={() => setAdminTab('edit')}
            className={`min-h-[44px] px-3.5 py-2 rounded-md text-[16px] font-medium transition flex items-center space-x-2 ${
              adminTab === 'edit' 
                ? 'bg-[var(--bg-card)] text-[var(--text-main)] border border-[var(--border-color)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            <Edit3 className="w-5 h-5 text-[var(--accent)] shrink-0" />
            <span>Edit</span>
          </button>
          <button
            onClick={() => setAdminTab('delete')}
            className={`min-h-[44px] px-3.5 py-2 rounded-md text-[16px] font-medium transition flex items-center space-x-2 ${
              adminTab === 'delete' 
                ? 'bg-[var(--bg-card)] text-[var(--text-main)] border border-[var(--border-color)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            <Trash2 className="w-5 h-5 text-[#ff3b30] shrink-0" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      {adminTab === 'branches' && (
        <div className="space-y-6">
          <form onSubmit={handleAddBranch} className="p-5 rounded-md border space-y-4 bg-[var(--bg-page)] border-[var(--border-color)]">
            <h3 className="text-[14px] lg:text-[15px] font-bold uppercase tracking-wider">Add New Engineering Branch</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="text-[12px] lg:text-[13px] font-semibold text-[var(--text-muted)] block mb-1.5">Code</label>
                <input 
                  type="text" 
                  placeholder="e.g., CHEM"
                  value={newBranchCode}
                  onChange={(e) => setNewBranchCode(e.target.value)}
                  className="w-full min-h-[44px] border rounded-md px-3.5 py-2.5 text-[16px] focus:outline-none focus:border-[var(--accent)] uppercase bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)]"
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[12px] lg:text-[13px] font-semibold text-[var(--text-muted)] block mb-1.5">Full Branch Name</label>
                <input 
                  type="text" 
                  placeholder="e.g., Chemical Engineering"
                  value={newBranchFullName}
                  onChange={(e) => setNewBranchFullName(e.target.value)}
                  className="w-full min-h-[44px] border rounded-md px-3.5 py-2.5 text-[16px] focus:outline-none focus:border-[var(--accent)] bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)]"
                  required
                />
              </div>
            </div>
            <button 
              type="submit" 
              disabled={isAddingBranch}
              className="w-full min-h-[44px] bg-[var(--accent)] text-[var(--accent-text)] hover:opacity-90 font-medium py-2.5 rounded-md text-[16px] transition disabled:opacity-50"
            >
              {isAddingBranch ? 'Adding Branch...' : 'Create Branch'}
            </button>
          </form>

          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {branches.map(b => (
              <div key={b.id || b.branchCode} className="p-3.5 rounded-md border flex items-center justify-between gap-3 transition bg-[var(--bg-page)] border-[var(--border-color)]">
                <div className="flex items-center space-x-3 min-w-0">
                  <span className="text-[12px] lg:text-[13px] font-bold px-2.5 py-0.5 rounded-full bg-[var(--accent)] text-[var(--accent-text)] shrink-0">{b.branchCode}</span>
                  <span className="text-[17px] lg:text-[18px] font-medium font-paper-serif truncate">{b.name}</span>
                </div>
                <button 
                  onClick={() => handleDeleteBranch(b)}
                  className="min-w-[44px] min-h-[44px] p-2.5 flex items-center justify-center text-[#ff3b30] hover:bg-[#ff3b30]/10 rounded-md transition shrink-0"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {adminTab === 'subjects' && (
        <div className="space-y-6">
          <form onSubmit={handleAddSubject} className="p-5 rounded-md border space-y-4 bg-[var(--bg-page)] border-[var(--border-color)]">
            <h3 className="text-[14px] lg:text-[15px] font-bold uppercase tracking-wider">Add New Subject</h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <label className="text-[12px] lg:text-[13px] font-semibold text-[var(--text-muted)] block mb-1.5">Select Branch</label>
                <select 
                  value={targetBranchForSubject} 
                  onChange={(e) => setTargetBranchForSubject(e.target.value)}
                  className="w-full min-h-[44px] border rounded-md px-3.5 py-2.5 text-[16px] focus:outline-none focus:border-[var(--accent)] bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)]"
                >
                  {branches.map(b => (
                    <option key={b.id || b.branchCode} value={b.branchCode}>{b.branchCode}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[12px] lg:text-[13px] font-semibold text-[var(--text-muted)] block mb-1.5">Semester</label>
                <select 
                  value={targetSemesterForSubject} 
                  onChange={(e) => setTargetSemesterForSubject(Number(e.target.value))}
                  className="w-full min-h-[44px] border rounded-md px-3.5 py-2.5 text-[16px] focus:outline-none focus:border-[var(--accent)] bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)]"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map(sem => (
                    <option key={sem} value={sem}>Semester {sem}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="text-[12px] lg:text-[13px] font-semibold text-[var(--text-muted)] block mb-1.5">Subject Name</label>
                <input 
                  type="text" 
                  placeholder="e.g., Thermodynamics / Signal Processing"
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  className="w-full min-h-[44px] border rounded-md px-3.5 py-2.5 text-[16px] focus:outline-none focus:border-[var(--accent)] bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)]"
                  required
                />
              </div>
            </div>
            <button 
              type="submit" 
              disabled={isAddingSubject}
              className="w-full min-h-[44px] bg-[var(--accent)] text-[var(--accent-text)] hover:opacity-90 font-medium py-2.5 rounded-md text-[16px] transition disabled:opacity-50"
            >
              {isAddingSubject ? 'Adding Subject...' : 'Add Subject to Branch'}
            </button>
          </form>

          {/* Quick populate button if EIC Semester 3 has few/no subjects */}
          {subjects.filter(s => s.branchId === 'EIC' && getSemester(s) === 3).length === 0 && (
            <div className="bg-[var(--bg-page)] border border-[var(--border-color)] rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-[14px] lg:text-[15px] font-bold text-[var(--accent)] flex items-center space-x-1.5">
                  <Sparkles className="w-5 h-5" />
                  <span>Quick Setup: EIC Curriculum</span>
                </h4>
                <p className="text-[14px] lg:text-[15px] text-[var(--text-muted)] mt-0.5">Pre-populate all 16 standard EIC subjects with one click.</p>
              </div>
              <button 
                onClick={handleSeedEIC} 
                disabled={isSeeding}
                className="min-h-[44px] px-4 py-2 bg-[var(--accent)] text-[var(--accent-text)] hover:opacity-90 text-[16px] font-medium rounded-md transition disabled:opacity-50 shrink-0"
              >
                {isSeeding ? 'Populating...' : 'Populate EIC Subjects'}
              </button>
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="text-[14px] lg:text-[15px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Configured Subjects ({subjects.length})</h3>
              {subjects.filter(s => s.branchId === 'EIC' && getSemester(s) === 3).length > 0 && (
                <button 
                  onClick={handleSeedEIC}
                  disabled={isSeeding}
                  className="min-h-[44px] text-[16px] text-[var(--accent)] hover:underline font-medium"
                >
                  + Add missing standard EIC subjects
                </button>
              )}
            </div>
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {subjects.length > 0 ? (
                subjects.map(s => (
                  <div key={s.id} className="p-3.5 rounded-md border flex flex-wrap sm:flex-nowrap items-center justify-between transition gap-2.5 bg-[var(--bg-page)] border-[var(--border-color)]">
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <span className="text-[12px] lg:text-[13px] font-bold px-2.5 py-0.5 rounded-full shrink-0 bg-[var(--text-main)] text-[var(--bg-card)]">{s.branchId}</span>
                      <span className="text-[17px] lg:text-[18px] font-medium font-paper-serif truncate">{s.name}</span>
                    </div>
                    <div className="flex items-center space-x-2 shrink-0">
                      <select
                        value={s.semester ?? ''}
                        onChange={(e) => handleSubjectSemesterChange(s, e.target.value)}
                        className="min-h-[44px] border rounded-md px-3 py-1.5 text-[16px] focus:outline-none focus:border-[var(--accent)] bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)]"
                      >
                        <option value="" disabled>Not set</option>
                        {[1, 2, 3, 4, 5, 6, 7, 8].map(sem => (
                          <option key={sem} value={sem}>Sem {sem}</option>
                        ))}
                      </select>
                      <button 
                        onClick={() => handleDeleteSubject(s)}
                        className="min-w-[44px] min-h-[44px] p-2.5 flex items-center justify-center text-[#ff3b30] hover:bg-[#ff3b30]/10 rounded-md transition"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-[14px] lg:text-[15px] text-[var(--text-muted)] text-center py-6">No subjects created yet. Add one above.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {adminTab === 'upload' && (
        <form onSubmit={handleUploadSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="text-[12px] lg:text-[13px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-2">Target Branch</label>
              <select 
                value={selectedBranch} 
                onChange={(e) => setSelectedBranch(e.target.value)}
                className="w-full min-h-[44px] border rounded-md px-4 py-2.5 text-[16px] focus:outline-none focus:border-[var(--accent)] bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)]"
              >
                {branches.map(b => (
                  <option key={b.id || b.branchCode} value={b.branchCode}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[12px] lg:text-[13px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-2">Semester</label>
              <select 
                value={selectedSemester} 
                onChange={(e) => setSelectedSemester(Number(e.target.value))}
                className="w-full min-h-[44px] border rounded-md px-4 py-2.5 text-[16px] focus:outline-none focus:border-[var(--accent)] bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)]"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map(sem => (
                  <option key={sem} value={sem}>Semester {sem}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[12px] lg:text-[13px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-2">Target Subject</label>
              <select 
                value={selectedSubject} 
                onChange={(e) => setSelectedSubject(e.target.value)}
                className="w-full min-h-[44px] border rounded-md px-4 py-2.5 text-[16px] focus:outline-none focus:border-[var(--accent)] bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)]"
                required
              >
                {branchSubjects.map(s => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-[12px] lg:text-[13px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-2">Category</label>
              <select 
                value={resourceType} 
                onChange={(e) => setResourceType(e.target.value)}
                className="w-full min-h-[44px] border rounded-md px-4 py-2.5 text-[16px] focus:outline-none focus:border-[var(--accent)] bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)]"
              >
                <option value="files">Class PPTs & Notes</option>
                <option value="tutorials">Tutorial Practice Sheet</option>
              </select>
            </div>
            <div>
              <label className="text-[12px] lg:text-[13px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-2">File Size</label>
              <input 
                type="text" 
                placeholder="e.g., 4.2 MB"
                value={fileSize} 
                onChange={(e) => setFileSize(e.target.value)}
                className="w-full min-h-[44px] border rounded-md px-4 py-2.5 text-[16px] focus:outline-none focus:border-[var(--accent)] bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)]"
              />
            </div>
          </div>

          <div>
            <label className="text-[12px] lg:text-[13px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-2">Resource Title</label>
            <input 
              type="text" 
              placeholder="e.g., Unit 1 Lecture Notes" 
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full min-h-[44px] border rounded-md px-4 py-2.5 text-[16px] focus:outline-none focus:border-[var(--accent)] bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)]"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-[12px] lg:text-[13px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-2">Instructor</label>
              <input 
                type="text" 
                placeholder="e.g., Prof. Sharma" 
                value={instructor}
                onChange={(e) => setInstructor(e.target.value)}
                className="w-full min-h-[44px] border rounded-md px-4 py-2.5 text-[16px] focus:outline-none focus:border-[var(--accent)] bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)]"
              />
            </div>
            <div>
              <label className="text-[12px] lg:text-[13px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-2">Google Drive Share Link</label>
              <input 
                type="text" 
                placeholder="https://drive.google.com/..." 
                value={fileUrl}
                onChange={(e) => setFileUrl(e.target.value)}
                className="w-full min-h-[44px] border rounded-md px-4 py-2.5 text-[16px] focus:outline-none focus:border-[var(--accent)] bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)]"
                required
              />
            </div>
          </div>

          <div>
            <label className="text-[12px] lg:text-[13px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-2">Description</label>
            <textarea 
              placeholder="Add summary notes or problem numbers..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows="2"
              className="w-full min-h-[44px] border rounded-md px-4 py-3 text-[16px] focus:outline-none focus:border-[var(--accent)] resize-none bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)]"
            />
          </div>

          <button 
            type="submit" 
            disabled={isSubmitting}
            className="w-full min-h-[44px] bg-[var(--accent)] text-[var(--accent-text)] hover:opacity-90 font-medium py-3.5 rounded-md text-[16px] transition disabled:opacity-50"
          >
            {isSubmitting ? 'Saving...' : 'Publish to Live Database'}
          </button>
        </form>
      )}

      {(adminTab === 'edit' || adminTab === 'delete') && (
        <div>
          <div className="relative mb-6">
            <Search className="w-5 h-5 text-[var(--text-muted)] absolute left-4 top-1/2 -translate-y-1/2" />
            <input 
              type="text"
              placeholder={`Search database records to ${adminTab}...`}
              value={manageSearch}
              onChange={(e) => setManageSearch(e.target.value)}
              className="w-full min-h-[44px] border rounded-md pl-12 pr-4 py-3 text-[16px] focus:outline-none focus:border-[var(--accent)] bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)]"
            />
          </div>

          <div className="space-y-3 max-h-[550px] overflow-y-auto pr-1">
            {filteredResources.map((res) => {
              const matchedSubj = subjects.find(s => s.id === res.subjectId);
              const subjSem = matchedSubj ? getSemester(matchedSubj) : null;
              return (
              <div key={res.id} className="p-4 sm:p-5 rounded-md border transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--bg-page)] border-[var(--border-color)]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="text-[12px] lg:text-[13px] uppercase font-bold px-2.5 py-0.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--accent)] shrink-0">
                      {res.category === 'files' ? 'PPT/Notes' : 'Tutorial'}
                    </span>
                    <h4 className="text-[17px] lg:text-[18px] font-semibold font-paper-serif break-words">{res.title}</h4>
                  </div>
                  <p className="text-[12px] lg:text-[13px] text-[var(--text-muted)]">
                    {res.branchId ? `${res.branchId} • ` : ''}
                    {res.subjectName}
                    {subjSem ? ` (Sem ${subjSem})` : ''}
                  </p>
                </div>

                <div className="shrink-0">
                  {adminTab === 'edit' ? (
                    <button
                      onClick={() => setEditingTarget({ ...res })}
                      className="min-h-[44px] px-4 py-2 bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--accent)] text-[var(--accent)] text-[16px] font-medium rounded-md transition flex items-center space-x-2"
                    >
                      <Edit3 className="w-5 h-5" />
                      <span>Edit</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => handleDelete(res)}
                      className="min-h-[44px] px-4 py-2 bg-[#ff3b30]/10 text-[#ff3b30] text-[16px] font-medium rounded-md transition flex items-center space-x-2"
                    >
                      <Trash2 className="w-5 h-5" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {editingTarget && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="border rounded-md p-6 md:p-8 max-w-lg w-full relative bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)]">
            <button 
              onClick={() => setEditingTarget(null)} 
              className="absolute top-4 right-4 min-w-[44px] min-h-[44px] p-2.5 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-main)] rounded-md"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="font-semibold font-paper-serif text-[24px] lg:text-[30px] tracking-tight mb-1 pr-10">Edit File Details</h3>
            <p className="text-[14px] lg:text-[15px] text-[var(--text-muted)] mb-6">Subject: {editingTarget.subjectName}</p>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="text-[12px] lg:text-[13px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-1.5">Title</label>
                <input 
                  type="text" 
                  value={editingTarget.title}
                  onChange={(e) => setEditingTarget({ ...editingTarget, title: e.target.value })}
                  className="w-full min-h-[44px] border rounded-md px-4 py-2.5 text-[16px] focus:outline-none focus:border-[var(--accent)] bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)]"
                  required
                />
              </div>

              <div>
                <label className="text-[12px] lg:text-[13px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-1.5">Google Drive Link</label>
                <input 
                  type="text" 
                  value={editingTarget.url || ''}
                  onChange={(e) => setEditingTarget({ ...editingTarget, url: e.target.value })}
                  className="w-full min-h-[44px] border rounded-md px-4 py-2.5 text-[16px] focus:outline-none focus:border-[var(--accent)] bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)]"
                  required
                />
              </div>

              <div className="flex space-x-3 pt-2">
                <button 
                  type="button" 
                  onClick={() => setEditingTarget(null)}
                  className="w-1/2 min-h-[44px] font-medium py-3 rounded-md text-[16px] transition border bg-[var(--bg-page)] border-[var(--border-color)] text-[var(--text-main)]"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  className="w-1/2 min-h-[44px] bg-[var(--accent)] text-[var(--accent-text)] hover:opacity-90 font-medium py-3 rounded-md text-[16px] transition"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
