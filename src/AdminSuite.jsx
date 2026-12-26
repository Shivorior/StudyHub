import React, { useState, useEffect } from 'react';
import {
  X, Search, Trash2, Edit3, PlusCircle, BookOpen, GitBranch, Sparkles
} from 'lucide-react';
import { db } from './firebase';
import {
  collection,
  addDoc,
  deleteDoc,
  updateDoc,
  doc
} from 'firebase/firestore/lite';
import {
  withTimeout,
  parseDriveLink,
  INITIAL_EIC_SUBJECTS,
  getSemester
} from './utils';

// Admin Management Suite
export default function AppleAdminSuite({ resources, subjects, branches, darkMode, onDataChange }) {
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
