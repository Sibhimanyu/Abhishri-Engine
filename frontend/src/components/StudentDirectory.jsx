import { CenteredSpinner } from './Spinner';
import React, { useState, useEffect } from 'react';
import { collection, query, onSnapshot, doc, where } from 'firebase/firestore';
import { firestore } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { useLocation } from 'react-router-dom';
import { Search, ChevronRight, UserPlus } from 'lucide-react';
import { isDiscontinued, isOnRolls, getDiscontinuationDate } from '../utils/reportUtils';
import { studentsInClass, NO_CLASS } from '../utils/reportClasses';
import { useReportClasses } from '../utils/useReportClasses';
import StudentProfile from './StudentProfile';
import StudentAdmissionForm from './StudentAdmissionForm';
import { formatPhones } from '../../../functions/src/shared/phone.mjs';
import { studentsWithPhoneIssues } from '../utils/phoneIssues';
import { PHONE_HELP } from '../utils/phoneFields';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Segmented from '../ui/Segmented';
import { EmptyState } from '../ui/Layout';
import { controlClass } from '../ui/styles';

const WINGS = [
  { value: 'preschool', label: 'Preschool' },
  { value: 'tuition', label: 'Tuition' },
];
import { access } from '../utils/access';

export default function StudentDirectory() {
  const { userData } = useAuth();
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [wingFilter, setWingFilter] = useState('preschool');
  const [selectedStudentId, setSelectedStudentId] = useState(null);
  // Discontinued students are kept on record, so the directory defaults to the active
  // roll and keeps them one click away rather than mixing them into everyday lists.
  const [statusFilter, setStatusFilter] = useState('active');
  const [classFilter, setClassFilter] = useState('');
  // "Numbers that need fixing": only students whose phone fields can't be read.
  const [phoneFilter, setPhoneFilter] = useState(false);
  const classes = useReportClasses();
  const [addingStudentType, setAddingStudentType] = useState(null);
  const location = useLocation();

  useEffect(() => {
    if (location.state?.studentId) {
      setSelectedStudentId(location.state.studentId);
    }
    if (location.state?.action === 'add') {
      setAddingStudentType(wingFilter || 'preschool');
      // clear state so it doesn't reopen on refresh
      window.history.replaceState({}, document.title);
    }
  }, [location.state, wingFilter]);

  const my = access(userData);
  const canView = my.canAny('student_directory', 'view', 'manage');
  const canEdit = my.can('student_directory', 'manage');
  // Admins and PRO (who can edit students) see the numbers that need fixing; teachers don't.
  const canFixPhones = canEdit;

  useEffect(() => {
    if (!canView) {
      setLoading(false);
      return;
    }

    setStudents([]);
    setLoading(true);

    const studentsRef = collection(firestore, 'students');
    const unsubscribe = onSnapshot(studentsRef, (snap) => {
      const studentsData = [];
      snap.forEach((d) => {
        const data = d.data();
        const sType = data.programType || data.studentType || 'preschool';
        if (sType === wingFilter) {
          studentsData.push({ id: d.id, ...data });
        }
      });
      
      // Sort alphabetically
      studentsData.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      setStudents(studentsData);
      setLoading(false);
    }, (err) => {
      console.warn('Failed to fetch students:', err);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [canView, wingFilter]);

  if (selectedStudentId) {
    return <StudentProfile 
             studentId={selectedStudentId}
             studentType={wingFilter}
             onBack={() => setSelectedStudentId(null)} 
             canEdit={canEdit}
           />;
  }

  if (addingStudentType) {
    return <StudentAdmissionForm 
             studentType={addingStudentType} 
             onBack={() => setAddingStudentType(null)} 
           />;
  }

  if (loading) {
    return (
      <CenteredSpinner />
    );
  }

  if (!canView) {
    return (
      <Alert tone="error" title="Access Denied">You do not have permission to view the Student Directory.</Alert>
    );
  }

  // "On rolls" means on the rolls today, so a student serving out a notice period (exit
  // date still ahead) stays on rolls, tagged as leaving, until that date passes.
  const activeCount = students.filter(s => isOnRolls(s)).length;
  const discontinuedCount = students.length - activeCount;

  const shownStudents = studentsInClass(students, classFilter, classes).filter(s => {
    if (statusFilter === 'active' && !isOnRolls(s)) return false;
    if (statusFilter === 'discontinued' && isOnRolls(s)) return false;
    return (s.name || '').toLowerCase().includes(searchTerm.toLowerCase());
  });
  const phoneIssuesById = canFixPhones
    ? Object.fromEntries(studentsWithPhoneIssues(shownStudents).map(r => [r.student.id, r.issues]))
    : {};
  const phoneIssueCount = Object.keys(phoneIssuesById).length;
  const showingPhoneIssues = phoneFilter && phoneIssueCount > 0;
  const filteredStudents = showingPhoneIssues ? shownStudents.filter(s => phoneIssuesById[s.id]) : shownStudents;

  return (
    <div className="space-y-6">
      
      <div className="bg-brand-card border border-brand-card-border rounded-xl shadow-sm overflow-hidden">
        <div className="p-4 md:p-6 border-b border-brand-card-border flex flex-col lg:flex-row justify-between gap-4">
          <Segmented options={WINGS} value={wingFilter} onChange={setWingFilter} ariaLabel="Wing" className="self-start" />
          
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1 lg:justify-end">
            <Segmented
              options={[
                { value: 'active', label: `On rolls (${activeCount})` },
                { value: 'discontinued', label: `Discontinued (${discontinuedCount})` },
                { value: 'all', label: 'All' }
              ]}
              value={statusFilter}
              onChange={setStatusFilter}
              ariaLabel="Which students"
              className="self-start max-w-full"
            />
            {wingFilter === 'preschool' && (
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                aria-label="Filter by class"
                className={controlClass}
              >
                <option value="">All classes</option>
                {classes.map(c => <option key={c} value={c}>{c}</option>)}
                <option value={NO_CLASS}>No class</option>
              </select>
            )}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-dim" size={16} />
              <input 
                type="text" placeholder="Search by name..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
                aria-label="Search by name"
                className={`${controlClass} pl-9 w-full sm:w-64`}
              />
            </div>
            {canEdit && (
              <div className="flex flex-col sm:flex-row gap-2">
                {wingFilter === 'preschool' && (
                  <Button variant="primary" icon={UserPlus} onClick={() => setAddingStudentType('preschool')} className="whitespace-nowrap">
                    Preschool Admission
                  </Button>
                )}
                {wingFilter === 'tuition' && (
                  <Button variant="primary" icon={UserPlus} onClick={() => setAddingStudentType('tuition')} className="whitespace-nowrap bg-brand-secondary! hover:bg-brand-secondary! hover:brightness-95">
                    Tuition Admission
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

        {phoneIssueCount > 0 && (
          <Alert
            tone="warning"
            className="rounded-none border-x-0 border-t-0 px-4 md:px-6"
            title={`${phoneIssueCount === 1 ? '1 student has a phone number' : `${phoneIssueCount} students have phone numbers`} that need fixing`}
            action={
              <Button
                size="sm"
                onClick={() => setPhoneFilter(f => !f)}
                aria-pressed={showingPhoneIssues}
                className="font-bold bg-transparent! border-amber-500/40! text-amber-800! dark:text-amber-300! hover:bg-amber-500/15!"
              >
                {showingPhoneIssues ? 'Show everyone' : 'Show them'}
              </Button>
            }
          >
            {showingPhoneIssues && <p className="text-xs">Open a student and edit the number. {PHONE_HELP}</p>}
          </Alert>
        )}

        {/* Directory Grid/List */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 p-6">
          {filteredStudents.length === 0 ? (
            <EmptyState className="col-span-full" icon={Search} title="No students match your criteria." />
          ) : (
            filteredStudents.map(student => (
              <div 
                key={student.id} 
                onClick={() => setSelectedStudentId(student.id)}
                className={`group border rounded-xl p-5 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-brand-primary/5 transition-all cursor-pointer bg-brand-card ${isDiscontinued(student) ? 'border-amber-500/40' : 'border-brand-card-border hover:border-brand-primary/40'}`}
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-brand-primary/10 text-brand-primary flex items-center justify-center font-bold text-xl">
                      {(student.name || 'S').charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <h4 className="font-bold text-brand-text transition-colors">{student.name}</h4>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`text-[10px] uppercase tracking-wide font-bold px-2 py-0.5 rounded-full ${
                          wingFilter === 'preschool' 
                            ? 'bg-brand-secondary/10 text-brand-secondary' 
                            : 'bg-yellow-500/10 text-yellow-600'
                        }`}>
                          {wingFilter}
                        </span>
                        {student.reportClass && (
                          <span className="text-[10px] uppercase tracking-wide font-bold px-2 py-0.5 rounded-full bg-brand-primary/10 text-brand-primary">
                            {student.reportClass}
                          </span>
                        )}
                        {isDiscontinued(student) && (
                          <span className="text-[10px] uppercase tracking-wide font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400">
                            {isOnRolls(student) && getDiscontinuationDate(student)
                              ? `Leaving ${getDiscontinuationDate(student).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
                              : 'Discontinued'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
                
                <div className="space-y-2 text-sm text-brand-text-dim">
                  <div className="flex justify-between"><span>Parent:</span> <span className="text-brand-text">{student.fatherName || student.motherName || 'N/A'}</span></div>
                  <div className="flex justify-between"><span>Phone:</span> <span className="text-brand-text">{formatPhones(student.fatherPhone || student.motherPhone) || 'N/A'}</span></div>
                  <div className="flex justify-between"><span>UID:</span> <span className="text-brand-text font-mono text-xs">{student.id.slice(-6).toUpperCase()}</span></div>
                </div>

                {showingPhoneIssues && phoneIssuesById[student.id] && (
                  <ul className="mt-3 space-y-1 rounded-lg bg-amber-500/10 border border-amber-500/20 p-2.5 text-xs text-amber-800 dark:text-amber-300">
                    {phoneIssuesById[student.id].map(issue => (
                      <li key={issue.field}><span className="font-bold">{issue.label}:</span> {issue.problem}</li>
                    ))}
                  </ul>
                )}

                <div className="mt-4 pt-4 border-t border-brand-card-border flex items-center justify-between text-brand-secondary text-sm font-medium transition-colors">
                  View Full Profile
                  <ChevronRight size={16} className="transform group-hover:translate-x-1 transition-transform" />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
