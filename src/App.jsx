import React, { useState, useEffect, useMemo } from 'react';
import {
  School,
  Users,
  BookOpen,
  Layers,
  UserCheck,
  GitMerge,
  ClipboardEdit,
  BarChart3,
  Printer,
  FileSpreadsheet,
  LogOut,
  Plus,
  Trash2,
  Edit3,
  Upload,
  Download,
  CheckCircle2,
  AlertCircle,
  Search,
  Sliders,
  Award,
  Sparkles,
  X,
  Save,
  Eye,
  Building2,
  Calendar,
  KeyRound,
  Filter
} from 'lucide-react';
import { initializeApp, getApps } from 'firebase/app';
import { getAnalytics } from 'firebase/analytics';
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  addDoc,
  deleteDoc,
  onSnapshot,
  writeBatch
} from 'firebase/firestore';

// ============================================================================
// KONFIGURASI FIREBASE & PENYIMPANAN HYBRID (FIRESTORE + LOCAL FALLBACK)
// ============================================================================
const APP_ID =
  typeof window !== 'undefined' && window.__app_id
    ? window.__app_id
    : 'siolani-manajemen-sekolah';

const USER_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDZFd7bQovKmyHiuOP2GlzV7f6xqtUmNS4',
  authDomain: 'manajemen-sekolah-c8a2a.firebaseapp.com',
  projectId: 'manajemen-sekolah-c8a2a',
  storageBucket: 'manajemen-sekolah-c8a2a.firebasestorage.app',
  messagingSenderId: '514308007115',
  appId: '1:514308007115:web:bbfecd507d64313d49674e',
  measurementId: 'G-FMZKGFTJ2Q'
};

let db = null;
let auth = null;
let analytics = null;
let isFirebaseEnabled = false;
let activeProjectId = USER_FIREBASE_CONFIG.projectId;

try {
  const activeConfig = USER_FIREBASE_CONFIG;
  if (activeConfig && activeConfig.apiKey) {
    const app = getApps().length === 0 ? initializeApp(activeConfig) : getApps()[0];
    db = getFirestore(app);
    auth = getAuth(app);
    activeProjectId = activeConfig.projectId || 'manajemen-sekolah-c8a2a';
    isFirebaseEnabled = true;

    if (typeof window !== 'undefined') {
      try {
        analytics = getAnalytics(app);
      } catch (analyticsErr) {
        console.info('Firebase Analytics dilewati pada lingkungan sandbox:', analyticsErr);
      }
    }
  }
} catch (err) {
  console.warn('Inisialisasi Firebase gagal, beralih ke penyimpanan lokal:', err);
  isFirebaseEnabled = false;
}

const LOCAL_STORAGE_KEY = 'siolani_local_db_v2';

const DEFAULT_SCHOOL_DATA = {
  namaPemda: 'PEMERINTAH KABUPATEN KEBUMEN',
  namaDinas: 'DINAS PENDIDIKAN, KEPEMUDAAN DAN OLAHRAGA',
  namaSekolah: 'SD NEGERI 1 NUSANTARA',
  alamat: 'Jl. Merdeka No. 45, Kec. Kutowinangun, Kab. Kebumen',
  npsn: '20305123',
  nss: '101030508001',
  telpEmail: '(0287) 381234 | sdn1nusantara@pendidikan.go.id',
  urlLogoPemda: '',
  urlLogoSekolah: '',
  namaKepsek: 'Drs. H. Ahmad Fauzi, M.Pd.',
  nipKepsek: '19680512 199203 1 008',
  tahunPelajaranAktif: '2025/2026 - Semester Genap',
  daftarTahunPelajaran: [
    '2025/2026 - Semester Ganjil',
    '2025/2026 - Semester Genap',
    '2026/2027 - Semester Ganjil'
  ],
  bobotPh: 50,
  bobotPts: 25,
  bobotPsas: 25
};

// ============================================================================
// FUNGSI UTILITAS PERHITUNGAN NILAI, CSV PARSER & EKSPOR EXCEL
// ============================================================================

/**
 * Menghitung Rata-rata PH (dari PH1..PH10 yang terisi) dan Nilai Akhir Berbobot
 */
function calculateGradeMetrics(gradeObj = {}, weights = { bobotPh: 50, bobotPts: 25, bobotPsas: 25 }) {
  const phValues = [];
  for (let i = 1; i <= 10; i++) {
    const raw = gradeObj[`ph${i}`];
    if (raw !== '' && raw !== null && raw !== undefined && !Number.isNaN(Number(raw))) {
      phValues.push(Number(raw));
    }
  }

  const rataPh =
    phValues.length > 0
      ? Number((phValues.reduce((acc, val) => acc + val, 0) / phValues.length).toFixed(1))
      : null;

  const hasPts =
    gradeObj.pts !== '' &&
    gradeObj.pts !== null &&
    gradeObj.pts !== undefined &&
    !Number.isNaN(Number(gradeObj.pts));
  const ptsVal = hasPts ? Number(gradeObj.pts) : null;

  const hasPsas =
    gradeObj.psas !== '' &&
    gradeObj.psas !== null &&
    gradeObj.psas !== undefined &&
    !Number.isNaN(Number(gradeObj.psas));
  const psasVal = hasPsas ? Number(gradeObj.psas) : null;

  const wPh = Number(weights?.bobotPh ?? 50);
  const wPts = Number(weights?.bobotPts ?? 25);
  const wPsas = Number(weights?.bobotPsas ?? 25);

  let weightedSum = 0;
  let activeWeight = 0;

  if (rataPh !== null && wPh > 0) {
    weightedSum += rataPh * wPh;
    activeWeight += wPh;
  }
  if (ptsVal !== null && wPts > 0) {
    weightedSum += ptsVal * wPts;
    activeWeight += wPts;
  }
  if (psasVal !== null && wPsas > 0) {
    weightedSum += psasVal * wPsas;
    activeWeight += wPsas;
  }

  const nilaiAkhir =
    activeWeight > 0 ? Math.round(weightedSum / activeWeight) : null;

  return {
    rataPh,
    ptsVal,
    psasVal,
    nilaiAkhir,
    jumlahPhTerisi: phValues.length
  };
}

/**
 * Memformat nilai rata-rata menjadi tepat 1 angka di belakang koma
 */
function formatOneDecimal(val) {
  if (val === null || val === undefined || val === '' || val === '-') return '-';
  const num = Number(val);
  return Number.isNaN(num) ? '-' : num.toFixed(1);
}

/**
 * Parser CSV sederhana mendukung koma maupun titik koma
 */
function parseCsvText(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) return [];

  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const splitLine = (line) =>
    line.split(delimiter).map((cell) => cell.replace(/^"|"$/g, '').trim());

  const headers = splitLine(lines[0]).map((h) => h.toLowerCase());
  return lines.slice(1).map((line) => {
    const cells = splitLine(line);
    const row = {};
    headers.forEach((header, idx) => {
      row[header] = cells[idx] !== undefined ? cells[idx] : '';
    });
    return row;
  });
}

/**
 * Mengunduh template CSV
 */
function downloadCsvTemplate(filename, headers, sampleRows) {
  const csvContent = [headers.join(','), ...sampleRows.map((r) => r.join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Mengekspor tabel rekap nilai ke file Excel (.xls)
 */
function exportReportToExcel({ title, subtitle, schoolData, rows, weights }) {
  const safeName = title.replace(/[^a-zA-Z0-9_-]/g, '_');
  const htmlTable = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:x="urn:schemas-microsoft-com:office:excel"
          xmlns="http://www.w3.org/TR/REC-html40">
    <head><meta charset="utf-8" /></head>
    <body>
      <table>
        <tr><td colspan="18" style="font-weight:bold;font-size:14pt;">${schoolData.namaPemda}</td></tr>
        <tr><td colspan="18" style="font-weight:bold;font-size:13pt;">${schoolData.namaDinas}</td></tr>
        <tr><td colspan="18" style="font-weight:bold;font-size:15pt;">${schoolData.namaSekolah}</td></tr>
        <tr><td colspan="18">${schoolData.alamat} | NPSN: ${schoolData.npsn}</td></tr>
        <tr><td colspan="18"></td></tr>
        <tr><td colspan="18" style="font-weight:bold;font-size:12pt;">${title}</td></tr>
        <tr><td colspan="18">${subtitle}</td></tr>
        <tr><td colspan="18">Bobot Penilaian: Rata PH (${weights.bobotPh}%) | PTS (${weights.bobotPts}%) | PSAS (${weights.bobotPsas}%)</td></tr>
        <tr><td colspan="18"></td></tr>
      </table>
      <table border="1" cellspacing="0" cellpadding="4">
        <thead>
          <tr style="background-color:#1e293b;color:#ffffff;font-weight:bold;">
            <th>No</th>
            <th>NIS / NISN</th>
            <th>Nama Murid</th>
            <th>L/P</th>
            <th>Kelas</th>
            <th>Mata Pelajaran</th>
            <th>KKTP</th>
            <th>PH 1</th>
            <th>PH 2</th>
            <th>PH 3</th>
            <th>PH 4</th>
            <th>PH 5</th>
            <th>PH 6</th>
            <th>PH 7</th>
            <th>PH 8</th>
            <th>PH 9</th>
            <th>PH 10</th>
            <th>Rata PH</th>
            <th>PTS</th>
            <th>PSAS</th>
            <th>Nilai Akhir</th>
            <th>Keterangan</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r, idx) => `
            <tr>
              <td>${idx + 1}</td>
              <td>${r.nis} / ${r.nisn}</td>
              <td>${r.namaSiswa}</td>
              <td>${r.lp}</td>
              <td>${r.namaKelas}</td>
              <td>${r.namaMapel}</td>
              <td>${r.kktp}</td>
              <td>${r.ph1 ?? ''}</td>
              <td>${r.ph2 ?? ''}</td>
              <td>${r.ph3 ?? ''}</td>
              <td>${r.ph4 ?? ''}</td>
              <td>${r.ph5 ?? ''}</td>
              <td>${r.ph6 ?? ''}</td>
              <td>${r.ph7 ?? ''}</td>
              <td>${r.ph8 ?? ''}</td>
              <td>${r.ph9 ?? ''}</td>
              <td>${r.ph10 ?? ''}</td>
              <td>${formatOneDecimal(r.rataPh)}</td>
              <td>${r.pts ?? ''}</td>
              <td>${r.psas ?? ''}</td>
              <td style="font-weight:bold;">${r.nilaiAkhir ?? '-'}</td>
              <td>${r.status}</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    </body>
    </html>
  `;

  const blob = new Blob([htmlTable], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Mengekspor tabel Leger Nilai (Semua Anak & Semua Mapel) beserta baris statistik bawah ke Excel (.xls)
 */
function exportLegerToExcel({ title, subtitle, schoolData, legerSubjects, legerRows, footerStats, weights }) {
  const safeName = title.replace(/[^a-zA-Z0-9_-]/g, '_');
  const totalCols = 9 + legerSubjects.length;

  const htmlTable = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:x="urn:schemas-microsoft-com:office:excel"
          xmlns="http://www.w3.org/TR/REC-html40">
    <head><meta charset="utf-8" /></head>
    <body>
      <table>
        <tr><td colspan="${totalCols}" style="font-weight:bold;font-size:14pt;">${schoolData.namaPemda}</td></tr>
        <tr><td colspan="${totalCols}" style="font-weight:bold;font-size:13pt;">${schoolData.namaDinas}</td></tr>
        <tr><td colspan="${totalCols}" style="font-weight:bold;font-size:15pt;">${schoolData.namaSekolah}</td></tr>
        <tr><td colspan="${totalCols}">${schoolData.alamat} | NPSN: ${schoolData.npsn}</td></tr>
        <tr><td colspan="${totalCols}"></td></tr>
        <tr><td colspan="${totalCols}" style="font-weight:bold;font-size:12pt;">${title}</td></tr>
        <tr><td colspan="${totalCols}">${subtitle}</td></tr>
        <tr><td colspan="${totalCols}">Bobot Penilaian: Rata PH (${weights.bobotPh}%) | PTS (${weights.bobotPts}%) | PSAS (${weights.bobotPsas}%)</td></tr>
        <tr><td colspan="${totalCols}"></td></tr>
      </table>
      <table border="1" cellspacing="0" cellpadding="4">
        <thead>
          <tr style="background-color:#1e293b;color:#ffffff;font-weight:bold;">
            <th>No</th>
            <th>NIS</th>
            <th>NISN</th>
            <th>Nama Murid</th>
            <th>L/P</th>
            ${legerSubjects
              .map(
                (s) =>
                  `<th>${s.namaMapel} (${s.kodeMapel})<br/><span style="font-size:9pt;">KKTP: ${s.kktp}</span></th>`
              )
              .join('')}
            <th>Jumlah</th>
            <th>Rata-Rata</th>
            <th>Peringkat</th>
            <th>Keterangan</th>
          </tr>
        </thead>
        <tbody>
          ${legerRows
            .map(
              (r, idx) => `
            <tr>
              <td>${idx + 1}</td>
              <td>${r.nis}</td>
              <td>${r.nisn}</td>
              <td>${r.namaSiswa}</td>
              <td>${r.lp}</td>
              ${legerSubjects
                .map((s) => {
                  const val = r.scoresBySubject[s.id];
                  return `<td style="text-align:center;">${val !== null && val !== undefined ? Math.round(Number(val)) : '-'}</td>`;
                })
                .join('')}
              <td style="text-align:center;font-weight:bold;">${r.jumlahNilai ?? '-'}</td>
              <td style="text-align:center;font-weight:bold;">${formatOneDecimal(r.rataRata)}</td>
              <td style="text-align:center;font-weight:bold;">${r.peringkat ?? '-'}</td>
              <td>${r.keterangan}</td>
            </tr>
          `
            )
            .join('')}
          <tr style="background-color:#f1f5f9;font-weight:bold;">
            <td colspan="5">Rata-Rata Nilai</td>
            ${legerSubjects
              .map(
                (s) =>
                  `<td style="text-align:center;">${formatOneDecimal(footerStats.avgBySubject[s.id])}</td>`
              )
              .join('')}
            <td style="text-align:center;">${formatOneDecimal(footerStats.avgJumlah)}</td>
            <td style="text-align:center;">${formatOneDecimal(footerStats.avgOverall)}</td>
            <td></td>
            <td></td>
          </tr>
          <tr style="background-color:#f8fafc;font-weight:bold;">
            <td colspan="5">Nilai Tertinggi</td>
            ${legerSubjects
              .map(
                (s) =>
                  `<td style="text-align:center;">${footerStats.maxBySubject[s.id] ?? '-'}</td>`
              )
              .join('')}
            <td style="text-align:center;">${footerStats.maxJumlah ?? '-'}</td>
            <td style="text-align:center;">${formatOneDecimal(footerStats.maxOverall)}</td>
            <td></td>
            <td></td>
          </tr>
          <tr style="background-color:#f8fafc;font-weight:bold;">
            <td colspan="5">Nilai Terendah</td>
            ${legerSubjects
              .map(
                (s) =>
                  `<td style="text-align:center;">${footerStats.minBySubject[s.id] ?? '-'}</td>`
              )
              .join('')}
            <td style="text-align:center;">${footerStats.minJumlah ?? '-'}</td>
            <td style="text-align:center;">${formatOneDecimal(footerStats.minOverall)}</td>
            <td></td>
            <td></td>
          </tr>
          <tr style="background-color:#ecfdf5;font-weight:bold;">
            <td colspan="5">Ketuntasan</td>
            ${legerSubjects
              .map(
                (s) =>
                  `<td style="text-align:center;">${footerStats.ketuntasanBySubject[s.id] ?? '-'}</td>`
              )
              .join('')}
            <td></td>
            <td style="text-align:center;">${footerStats.ketuntasanOverall ?? '-'}</td>
            <td></td>
            <td></td>
          </tr>
        </tbody>
      </table>
    </body>
    </html>
  `;

  const blob = new Blob([htmlTable], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Mengurutkan daftar murid berdasarkan nama secara alfabetis (A-Z)
 */
function sortStudentsAZ(list = []) {
  return [...list].sort((a, b) =>
    (a?.nama || '').localeCompare(b?.nama || '', 'id', { sensitivity: 'base' })
  );
}

/**
 * Membersihkan ID dokumen agar aman untuk Firestore (menghindari karakter '/' yang memecah path)
 */
function sanitizeDocId(rawId) {
  return String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
}

// ============================================================================
// KOMPONEN UTAMA APLIKASI SIOLANI
// ============================================================================
class SiolaniErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || String(error)
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white rounded-2xl border border-rose-200 p-6 shadow-md space-y-3">
            <h2 className="text-lg font-bold text-rose-700">Terjadi Kesalahan Tampilan</h2>
            <p className="text-xs text-slate-600">{this.state.errorMessage}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
            >
              Muat Ulang Tampilan
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function SiolaniMain() {
  // State Autentikasi & Sesi Pengguna
  const [fbReady, setFbReady] = useState(!isFirebaseEnabled);
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [firestoreBlocked, setFirestoreBlocked] = useState(false);
  const [firebaseNote, setFirebaseNote] = useState('');
  const [currentUser, setCurrentUser] = useState(null);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');

  // State Notifikasi Toast & Konfirmasi Modal
  const [toast, setToast] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null);

  // State Data Master & Transaksi SIOLANI
  const [schoolData, setSchoolData] = useState(DEFAULT_SCHOOL_DATA);
  const [selectedTahun, setSelectedTahun] = useState(DEFAULT_SCHOOL_DATA.tahunPelajaranAktif);
  const [hasManualTahunChange, setHasManualTahunChange] = useState(false);
  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [studentMappings, setStudentMappings] = useState([]);
  const [subjectMappings, setSubjectMappings] = useState([]);
  const [grades, setGrades] = useState([]);
  const [activeTab, setActiveTab] = useState('admin_school');
  const [isInitializingSeed, setIsInitializingSeed] = useState(false);

  const canUseFirestore = isFirebaseEnabled && Boolean(db) && !firestoreBlocked;

  const showToast = (message, type = 'success') => {
    const safeMsg = String(message);
    setToast({ message: safeMsg, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === safeMsg ? null : prev));
    }, 3500);
  };

  // Inisialisasi Auth Firebase (Anonymous Auth / Custom Token) sebelum query Firestore
  useEffect(() => {
    if (!isFirebaseEnabled || !auth) return;
    let isMounted = true;

    const initAuth = async () => {
      try {
        const rawHostConfig =
          typeof window !== 'undefined' ? window.__firebase_config : null;
        const hostParsed =
          rawHostConfig && typeof rawHostConfig === 'string'
            ? JSON.parse(rawHostConfig)
            : rawHostConfig;
        const initialToken =
          typeof window !== 'undefined' ? window.__initial_auth_token : null;

        if (
          initialToken &&
          hostParsed &&
          hostParsed.projectId === activeProjectId
        ) {
          await signInWithCustomToken(auth, initialToken);
        } else if (!auth.currentUser) {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.warn('Autentikasi Firebase gagal, beralih ke mode lokal:', err);
        if (isMounted) {
          setFirestoreBlocked(true);
          setFirebaseNote(
            err?.code === 'auth/operation-not-allowed'
              ? 'Aktifkan Anonymous Sign-In di Firebase Console > Authentication.'
              : `Fallback Lokal (${err?.code || 'auth-error'})`
          );
          setFbReady(true);
        }
      }
    };

    initAuth();

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (!isMounted) return;
      setFirebaseUser(user || null);
      if (user) {
        setFbReady(true);
      }
    });

    return () => {
      isMounted = false;
      unsubAuth();
    };
  }, []);

  // Sinkronisasi Real-Time Firestore dengan Error Handler & Fallback LocalStorage
  useEffect(() => {
    if (!fbReady) return;
    if (canUseFirestore && !firebaseUser) return;

    if (!canUseFirestore) {
      try {
        const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.schoolData) {
            setSchoolData({ ...DEFAULT_SCHOOL_DATA, ...parsed.schoolData });
            setSelectedTahun(
              parsed.schoolData.tahunPelajaranAktif || DEFAULT_SCHOOL_DATA.tahunPelajaranAktif
            );
          }
          setStudents(parsed.students || []);
          setClasses(parsed.classes || []);
          setSubjects(parsed.subjects || []);
          setAccounts(parsed.accounts || []);
          setStudentMappings(parsed.studentMappings || []);
          setSubjectMappings(parsed.subjectMappings || []);
          setGrades(parsed.grades || []);
        }
      } catch (e) {
        console.error('Gagal memuat data lokal:', e);
      }
      return;
    }

    const basePath = ['artifacts', APP_ID, 'public', 'data'];

    const handleSnapshotError = (err) => {
      console.warn('Firestore snapshot listener error, beralih ke penyimpanan lokal:', err);
      setFirestoreBlocked(true);
      setFirebaseNote(
        err?.code === 'permission-denied'
          ? 'Periksa Firestore Security Rules agar mengizinkan akses baca/tulis.'
          : `Fallback Lokal (${err?.code || 'firestore-error'})`
      );
      if (err?.code === 'permission-denied') {
        showToast(
          'Izin Firestore ditolak (permission-denied). Aplikasi otomatis beralih ke Mode Lokal.',
          'error'
        );
      }
    };

    const unsubSchool = onSnapshot(
      doc(db, ...basePath, 'settings', 'school'),
      (snap) => {
        if (snap.exists()) {
          const data = { ...DEFAULT_SCHOOL_DATA, ...snap.data() };
          setSchoolData(data);
          if (!hasManualTahunChange && data.tahunPelajaranAktif) {
            setSelectedTahun(data.tahunPelajaranAktif);
          }
        }
      },
      handleSnapshotError
    );

    const unsubStudents = onSnapshot(
      collection(db, ...basePath, 'students'),
      (snap) => {
        setStudents(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      handleSnapshotError
    );

    const unsubClasses = onSnapshot(
      collection(db, ...basePath, 'classes'),
      (snap) => {
        setClasses(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      handleSnapshotError
    );

    const unsubSubjects = onSnapshot(
      collection(db, ...basePath, 'subjects'),
      (snap) => {
        setSubjects(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      handleSnapshotError
    );

    const unsubAccounts = onSnapshot(
      collection(db, ...basePath, 'accounts'),
      (snap) => {
        setAccounts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      handleSnapshotError
    );

    const unsubStdMap = onSnapshot(
      collection(db, ...basePath, 'studentMappings'),
      (snap) => {
        if (snap.empty) {
          try {
            const cached = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || '{}');
            if (Array.isArray(cached.studentMappings) && cached.studentMappings.length > 0) {
              const sanitized = cached.studentMappings.map((item) => ({
                ...item,
                id: sanitizeDocId(`smap_${item.tahunPelajaran}_${item.studentId}`)
              }));
              setStudentMappings(sanitized);
              batchUpsertItems('studentMappings', sanitized);
              return;
            }
          } catch (e) {
            console.warn('Gagal memulihkan studentMappings lokal:', e);
          }
        }
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setStudentMappings(list);
        syncLocalState({ studentMappings: list });
      },
      handleSnapshotError
    );

    const unsubSubMap = onSnapshot(
      collection(db, ...basePath, 'subjectMappings'),
      (snap) => {
        if (snap.empty) {
          try {
            const cached = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || '{}');
            if (Array.isArray(cached.subjectMappings) && cached.subjectMappings.length > 0) {
              const sanitized = cached.subjectMappings.map((item) => ({
                ...item,
                id: sanitizeDocId(`mmap_${item.tahunPelajaran}_${item.classId}_${item.subjectId}`)
              }));
              setSubjectMappings(sanitized);
              batchUpsertItems('subjectMappings', sanitized);
              return;
            }
          } catch (e) {
            console.warn('Gagal memulihkan subjectMappings lokal:', e);
          }
        }
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setSubjectMappings(list);
        syncLocalState({ subjectMappings: list });
      },
      handleSnapshotError
    );

    const unsubGrades = onSnapshot(
      collection(db, ...basePath, 'grades'),
      (snap) => {
        if (snap.empty) {
          try {
            const cached = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || '{}');
            if (Array.isArray(cached.grades) && cached.grades.length > 0) {
              const sanitized = cached.grades.map((item) => ({
                ...item,
                id: sanitizeDocId(
                  `grd_${item.tahunPelajaran}_${item.classId}_${item.subjectId}_${item.studentId}`
                )
              }));
              setGrades(sanitized);
              batchUpsertItems('grades', sanitized);
              return;
            }
          } catch (e) {
            console.warn('Gagal memulihkan grades lokal:', e);
          }
        }
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setGrades(list);
        syncLocalState({ grades: list });
      },
      handleSnapshotError
    );

    return () => {
      unsubSchool();
      unsubStudents();
      unsubClasses();
      unsubSubjects();
      unsubAccounts();
      unsubStdMap();
      unsubSubMap();
      unsubGrades();
    };
  }, [fbReady, canUseFirestore, firebaseUser, hasManualTahunChange]);

  // Helper Persistensi LocalStorage bila mode offline/lokal atau Firestore diblokir
  const syncLocalState = (patch) => {
    try {
      const current = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || '{}');
      const next = {
        schoolData,
        students,
        classes,
        subjects,
        accounts,
        studentMappings,
        subjectMappings,
        grades,
        ...current,
        ...patch
      };
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(next));
    } catch (e) {
      console.error('Gagal menyimpan ke localStorage:', e);
    }
  };

  // Operasi CRUD Universal (Firestore + Fallback Otomatis ke LocalStorage)
  const saveSchoolData = async (updatedSchool) => {
    const merged = { ...schoolData, ...updatedSchool };
    setSchoolData(merged);
    if (updatedSchool.tahunPelajaranAktif) {
      setSelectedTahun(updatedSchool.tahunPelajaranAktif);
    }
    syncLocalState({ schoolData: merged });

    if (canUseFirestore) {
      try {
        await setDoc(doc(db, 'artifacts', APP_ID, 'public', 'data', 'settings', 'school'), merged, {
          merge: true
        });
      } catch (err) {
        console.warn('Gagal menulis pengaturan ke Firestore, disimpan lokal:', err);
        setFirestoreBlocked(true);
      }
    }
    showToast('Data Sekolah, Akademik & Bobot Nilai berhasil disimpan!');
  };

  const applyLocalUpsert = (colName, payload, id) => {
    const updater = (prev) => {
      const exists = prev.some((x) => x.id === id);
      return exists ? prev.map((x) => (x.id === id ? payload : x)) : [...prev, payload];
    };
    if (colName === 'students') {
      setStudents((p) => {
        const n = updater(p);
        syncLocalState({ students: n });
        return n;
      });
    } else if (colName === 'classes') {
      setClasses((p) => {
        const n = updater(p);
        syncLocalState({ classes: n });
        return n;
      });
    } else if (colName === 'subjects') {
      setSubjects((p) => {
        const n = updater(p);
        syncLocalState({ subjects: n });
        return n;
      });
    } else if (colName === 'accounts') {
      setAccounts((p) => {
        const n = updater(p);
        syncLocalState({ accounts: n });
        return n;
      });
    } else if (colName === 'studentMappings') {
      setStudentMappings((p) => {
        const n = updater(p);
        syncLocalState({ studentMappings: n });
        return n;
      });
    } else if (colName === 'subjectMappings') {
      setSubjectMappings((p) => {
        const n = updater(p);
        syncLocalState({ subjectMappings: n });
        return n;
      });
    } else if (colName === 'grades') {
      setGrades((p) => {
        const n = updater(p);
        syncLocalState({ grades: n });
        return n;
      });
    }
  };

  const upsertItem = async (colName, itemData, customId = null) => {
    const rawId =
      customId ||
      itemData.id ||
      `${colName}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const id = sanitizeDocId(rawId);
    const payload = { ...itemData, id };

    applyLocalUpsert(colName, payload, id);

    if (canUseFirestore) {
      try {
        await setDoc(doc(db, 'artifacts', APP_ID, 'public', 'data', colName, id), payload, {
          merge: true
        });
        return payload;
      } catch (err) {
        console.warn(`Gagal menulis ke Firestore (${colName}), beralih ke lokal:`, err);
        setFirestoreBlocked(true);
      }
    }

    return payload;
  };

  const applyLocalBatchUpsert = (colName, prepared) => {
    const mergeFn = (prev) => {
      const map = new Map(prev.map((x) => [x.id, x]));
      prepared.forEach((x) => map.set(x.id, x));
      return Array.from(map.values());
    };
    if (colName === 'students') {
      setStudents((p) => {
        const n = mergeFn(p);
        syncLocalState({ students: n });
        return n;
      });
    } else if (colName === 'classes') {
      setClasses((p) => {
        const n = mergeFn(p);
        syncLocalState({ classes: n });
        return n;
      });
    } else if (colName === 'subjects') {
      setSubjects((p) => {
        const n = mergeFn(p);
        syncLocalState({ subjects: n });
        return n;
      });
    } else if (colName === 'accounts') {
      setAccounts((p) => {
        const n = mergeFn(p);
        syncLocalState({ accounts: n });
        return n;
      });
    } else if (colName === 'studentMappings') {
      setStudentMappings((p) => {
        const n = mergeFn(p);
        syncLocalState({ studentMappings: n });
        return n;
      });
    } else if (colName === 'subjectMappings') {
      setSubjectMappings((p) => {
        const n = mergeFn(p);
        syncLocalState({ subjectMappings: n });
        return n;
      });
    } else if (colName === 'grades') {
      setGrades((p) => {
        const n = mergeFn(p);
        syncLocalState({ grades: n });
        return n;
      });
    }
  };

  const batchUpsertItems = async (colName, itemsList) => {
    if (!itemsList || itemsList.length === 0) return;
    const prepared = itemsList.map((item, idx) => {
      const rawId =
        item.id || `${colName}_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
      const id = sanitizeDocId(rawId);
      return { ...item, id };
    });

    applyLocalBatchUpsert(colName, prepared);

    if (canUseFirestore) {
      try {
        const batch = writeBatch(db);
        prepared.forEach((item) => {
          const ref = doc(db, 'artifacts', APP_ID, 'public', 'data', colName, item.id);
          batch.set(ref, item, { merge: true });
        });
        await batch.commit();
        return;
      } catch (err) {
        console.warn(`Gagal batch write ke Firestore (${colName}), beralih ke lokal:`, err);
        setFirestoreBlocked(true);
      }
    }
  };

  const applyLocalDelete = (colName, targetId) => {
    const filterFn = (prev) => prev.filter((x) => x.id !== targetId);
    if (colName === 'students') {
      setStudents((p) => {
        const n = filterFn(p);
        syncLocalState({ students: n });
        return n;
      });
    } else if (colName === 'classes') {
      setClasses((p) => {
        const n = filterFn(p);
        syncLocalState({ classes: n });
        return n;
      });
    } else if (colName === 'subjects') {
      setSubjects((p) => {
        const n = filterFn(p);
        syncLocalState({ subjects: n });
        return n;
      });
    } else if (colName === 'accounts') {
      setAccounts((p) => {
        const n = filterFn(p);
        syncLocalState({ accounts: n });
        return n;
      });
    } else if (colName === 'studentMappings') {
      setStudentMappings((p) => {
        const n = filterFn(p);
        syncLocalState({ studentMappings: n });
        return n;
      });
    } else if (colName === 'subjectMappings') {
      setSubjectMappings((p) => {
        const n = filterFn(p);
        syncLocalState({ subjectMappings: n });
        return n;
      });
    } else if (colName === 'grades') {
      setGrades((p) => {
        const n = filterFn(p);
        syncLocalState({ grades: n });
        return n;
      });
    }
  };

  const deleteItem = async (colName, id) => {
    const safeId = sanitizeDocId(id);
    applyLocalDelete(colName, id);
    if (safeId !== id) {
      applyLocalDelete(colName, safeId);
    }

    if (canUseFirestore) {
      try {
        await deleteDoc(doc(db, 'artifacts', APP_ID, 'public', 'data', colName, safeId));
        return;
      } catch (err) {
        console.warn(`Gagal menghapus di Firestore (${colName}), beralih ke lokal:`, err);
        setFirestoreBlocked(true);
      }
    }
  };

  // Inisialisasi Data Contoh Sekolah Lengkap (1-Klik)
  const seedDemoSchoolData = async () => {
    setIsInitializingSeed(true);
    try {
      const tahun = DEFAULT_SCHOOL_DATA.tahunPelajaranAktif;
      await saveSchoolData(DEFAULT_SCHOOL_DATA);

      const demoAccounts = [
        {
          id: 'acc_admin',
          nama: 'Budi Santoso, S.Kom.',
          nip: '19880415 201502 1 002',
          role: 'Administrator',
          username: 'admin',
          password: '123'
        },
        {
          id: 'acc_guru1',
          nama: 'Siti Aminah, S.Pd.',
          nip: '19850720 201001 2 014',
          role: 'Guru Kelas',
          username: 'guru',
          password: '123'
        },
        {
          id: 'acc_guru2',
          nama: 'Rizky Pratama, S.Pd.',
          nip: '19910311 201903 1 006',
          role: 'Guru Mata Pelajaran',
          username: 'gurumapel',
          password: '123'
        },
        {
          id: 'acc_ks',
          nama: 'Drs. H. Ahmad Fauzi, M.Pd.',
          nip: '19680512 199203 1 008',
          role: 'KS',
          username: 'kepsek',
          password: '123'
        }
      ];

      const demoClasses = [
        { id: 'cls_5a', kodeKelas: 'KLS-5A', tingkatKelas: '5', namaKelas: 'Kelas 5A' },
        { id: 'cls_5b', kodeKelas: 'KLS-5B', tingkatKelas: '5', namaKelas: 'Kelas 5B' },
        { id: 'cls_6a', kodeKelas: 'KLS-6A', tingkatKelas: '6', namaKelas: 'Kelas 6A' }
      ];

      const demoSubjects = [
        { id: 'sub_mtk', kodeMapel: 'MTK', namaMapel: 'Matematika' },
        { id: 'sub_bin', kodeMapel: 'BIN', namaMapel: 'Bahasa Indonesia' },
        { id: 'sub_ipas', kodeMapel: 'IPAS', namaMapel: 'Ilmu Pengetahuan Alam & Sosial' },
        { id: 'sub_pkn', kodeMapel: 'PPKN', namaMapel: 'Pendidikan Pancasila' }
      ];

      const demoStudents = [
        { id: 'std_1', nis: '2025001', nisn: '0134567801', nama: 'Alya Putri Ramadhani', lp: 'P' },
        { id: 'std_2', nis: '2025002', nisn: '0134567802', nama: 'Bagas Saputra Wijaya', lp: 'L' },
        { id: 'std_3', nis: '2025003', nisn: '0134567803', nama: 'Citra Dewi Lestari', lp: 'P' },
        { id: 'std_4', nis: '2025004', nisn: '0134567804', nama: 'Dimas Pratama Putra', lp: 'L' },
        { id: 'std_5', nis: '2025005', nisn: '0134567805', nama: 'Eka Nabila Azzahra', lp: 'P' },
        { id: 'std_6', nis: '2025006', nisn: '0134567806', nama: 'Fajar Nugroho', lp: 'L' },
        { id: 'std_7', nis: '2025007', nisn: '0134567807', nama: 'Gita Maharani', lp: 'P' },
        { id: 'std_8', nis: '2025008', nisn: '0134567808', nama: 'Hafiz Alfarizi', lp: 'L' }
      ];

      const demoStdMappings = [
        { id: 'smap_1', tahunPelajaran: tahun, studentId: 'std_1', classId: 'cls_5a' },
        { id: 'smap_2', tahunPelajaran: tahun, studentId: 'std_2', classId: 'cls_5a' },
        { id: 'smap_3', tahunPelajaran: tahun, studentId: 'std_3', classId: 'cls_5a' },
        { id: 'smap_4', tahunPelajaran: tahun, studentId: 'std_4', classId: 'cls_5a' },
        { id: 'smap_5', tahunPelajaran: tahun, studentId: 'std_5', classId: 'cls_5a' },
        { id: 'smap_6', tahunPelajaran: tahun, studentId: 'std_6', classId: 'cls_5b' },
        { id: 'smap_7', tahunPelajaran: tahun, studentId: 'std_7', classId: 'cls_5b' },
        { id: 'smap_8', tahunPelajaran: tahun, studentId: 'std_8', classId: 'cls_5b' }
      ];

      const demoSubMappings = [
        {
          id: 'mmap_1',
          tahunPelajaran: tahun,
          classId: 'cls_5a',
          subjectId: 'sub_mtk',
          kktp: 75,
          teacherId: 'acc_guru1'
        },
        {
          id: 'mmap_2',
          tahunPelajaran: tahun,
          classId: 'cls_5a',
          subjectId: 'sub_bin',
          kktp: 75,
          teacherId: 'acc_guru1'
        },
        {
          id: 'mmap_3',
          tahunPelajaran: tahun,
          classId: 'cls_5a',
          subjectId: 'sub_ipas',
          kktp: 72,
          teacherId: 'acc_guru2'
        },
        {
          id: 'mmap_4',
          tahunPelajaran: tahun,
          classId: 'cls_5b',
          subjectId: 'sub_mtk',
          kktp: 75,
          teacherId: 'acc_guru2'
        }
      ];

      const demoGrades = [
        {
          id: `grd_${tahun}_cls_5a_sub_mtk_std_1`,
          tahunPelajaran: tahun,
          classId: 'cls_5a',
          subjectId: 'sub_mtk',
          studentId: 'std_1',
          ph1: 88,
          ph2: 90,
          ph3: 86,
          ph4: 92,
          pts: 89,
          psas: 91
        },
        {
          id: `grd_${tahun}_cls_5a_sub_mtk_std_2`,
          tahunPelajaran: tahun,
          classId: 'cls_5a',
          subjectId: 'sub_mtk',
          studentId: 'std_2',
          ph1: 72,
          ph2: 70,
          ph3: 74,
          pts: 71,
          psas: 73
        },
        {
          id: `grd_${tahun}_cls_5a_sub_mtk_std_3`,
          tahunPelajaran: tahun,
          classId: 'cls_5a',
          subjectId: 'sub_mtk',
          studentId: 'std_3',
          ph1: 82,
          ph2: 85,
          ph3: 80,
          pts: 84,
          psas: 86
        },
        {
          id: `grd_${tahun}_cls_5a_sub_mtk_std_4`,
          tahunPelajaran: tahun,
          classId: 'cls_5a',
          subjectId: 'sub_mtk',
          studentId: 'std_4',
          ph1: 78,
          ph2: 76,
          ph3: 80,
          pts: 77,
          psas: 79
        },
        {
          id: `grd_${tahun}_cls_5a_sub_mtk_std_5`,
          tahunPelajaran: tahun,
          classId: 'cls_5a',
          subjectId: 'sub_mtk',
          studentId: 'std_5',
          ph1: 92,
          ph2: 94,
          ph3: 90,
          pts: 93,
          psas: 95
        },
        {
          id: `grd_${tahun}_cls_5a_sub_bin_std_1`,
          tahunPelajaran: tahun,
          classId: 'cls_5a',
          subjectId: 'sub_bin',
          studentId: 'std_1',
          ph1: 90,
          ph2: 88,
          pts: 87,
          psas: 92
        },
        {
          id: `grd_${tahun}_cls_5a_sub_bin_std_2`,
          tahunPelajaran: tahun,
          classId: 'cls_5a',
          subjectId: 'sub_bin',
          studentId: 'std_2',
          ph1: 78,
          ph2: 80,
          pts: 76,
          psas: 81
        },
        {
          id: `grd_${tahun}_cls_5a_sub_ipas_std_1`,
          tahunPelajaran: tahun,
          classId: 'cls_5a',
          subjectId: 'sub_ipas',
          studentId: 'std_1',
          ph1: 85,
          ph2: 89,
          pts: 86,
          psas: 88
        },
        {
          id: `grd_${tahun}_cls_5b_sub_mtk_std_6`,
          tahunPelajaran: tahun,
          classId: 'cls_5b',
          subjectId: 'sub_mtk',
          studentId: 'std_6',
          ph1: 80,
          ph2: 82,
          pts: 79,
          psas: 84
        }
      ];

      await batchUpsertItems('accounts', demoAccounts);
      await batchUpsertItems('classes', demoClasses);
      await batchUpsertItems('subjects', demoSubjects);
      await batchUpsertItems('students', demoStudents);
      await batchUpsertItems('studentMappings', demoStdMappings);
      await batchUpsertItems('subjectMappings', demoSubMappings);
      await batchUpsertItems('grades', demoGrades);

      showToast('Data contoh sekolah, akun, mapping & nilai berhasil dibuat!');
    } catch (e) {
      console.error(e);
      showToast('Gagal menginisialisasi data contoh.', 'error');
    } finally {
      setIsInitializingSeed(false);
    }
  };

  // Handler Login
  const handleLogin = (e) => {
    e.preventDefault();
    setLoginError('');
    const u = loginUsername.trim();
    const p = loginPassword.trim();

    if (!u || !p) {
      setLoginError('Masukkan Username dan Password.');
      return;
    }

    const found = accounts.find(
      (acc) => acc.username.toLowerCase() === u.toLowerCase() && acc.password === p
    );

    if (found) {
      loginAsUser(found);
      return;
    }

    // Fallback Administrator bawaan (admin / admin123):
    // Tetap aktif selama belum ada akun Administrator khusus di database,
    // atau saat akun admin masih menggunakan data contoh bawaan.
    const adminAccounts = accounts.filter((acc) => acc.role === 'Administrator');
    const isUsingDefaultDemoAdmin =
      adminAccounts.length === 1 &&
      adminAccounts[0].id === 'acc_admin' &&
      adminAccounts[0].password === '123';

    if (
      u.toLowerCase() === 'admin' &&
      p === 'admin123' &&
      (adminAccounts.length === 0 || isUsingDefaultDemoAdmin)
    ) {
      const defaultAdmin = adminAccounts[0] || {
        id: 'default_admin',
        nama: 'Administrator Utama',
        nip: '-',
        role: 'Administrator',
        username: 'admin'
      };
      loginAsUser(defaultAdmin);
      return;
    }

    setLoginError('Username atau Password tidak sesuai. Silakan periksa kembali.');
  };

  const loginAsUser = (user) => {
    setCurrentUser(user);
    setLoginError('');
    if (user.role === 'Administrator') {
      setActiveTab('admin_school');
    } else if (user.role === 'KS') {
      setActiveTab('ks_recap');
    } else {
      setActiveTab('teacher_grades');
    }
    showToast(`Selamat datang, ${user.nama} (${user.role})`);
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setLoginUsername('');
    setLoginPassword('');
  };

  // Definisi Menu Berdasarkan Role Sesuai Flowchart
  const navigationMenus = useMemo(() => {
    if (!currentUser) return [];
    if (currentUser.role === 'Administrator') {
      return [
        { id: 'admin_school', label: 'Data Sekolah & Akademik', icon: Building2 },
        { id: 'admin_students', label: 'Data Murid', icon: Users },
        { id: 'admin_classes', label: 'Data Kelas', icon: Layers },
        { id: 'admin_subjects', label: 'Data Mata Pelajaran', icon: BookOpen },
        { id: 'admin_accounts', label: 'Data Akun Pengguna', icon: UserCheck },
        { id: 'admin_map_students', label: 'Mapping Siswa & Kelas', icon: GitMerge },
        { id: 'admin_map_subjects', label: 'Mapping Mapel, KKTP & Guru', icon: Sliders }
      ];
    }
    if (currentUser.role === 'KS') {
      return [
        {
          id: 'ks_recap',
          label: 'Rekap & Analisis Semua Mapel & Kelas',
          icon: BarChart3
        }
      ];
    }
    // Role Guru Kelas / Guru Mata Pelajaran
    return [
      { id: 'teacher_grades', label: 'Olah Nilai (PH, PTS, PSAS)', icon: ClipboardEdit },
      { id: 'teacher_recap', label: 'Rekap, Analisis, Cetak & Excel', icon: BarChart3 }
    ];
  }, [currentUser]);

  // ============================================================================
  // HALAMAN LOGIN (BILA BELUM MASUK)
  // ============================================================================
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 flex flex-col justify-center items-center p-4 sm:p-6">
        {toast && (
          <div
            className={`fixed top-4 right-4 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg text-sm font-medium text-white ${
              toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
            }`}
          >
            {toast.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
            <span>{toast.message}</span>
          </div>
        )}

        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200/60">
          {/* Panel Kiri: Informasi Sistem & Akses Cepat Demo */}
          <div className="lg:col-span-6 bg-gradient-to-br from-indigo-600 via-blue-700 to-slate-900 p-8 text-white flex flex-col justify-between">
            <div>
              <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-white/15 backdrop-blur-sm text-xs font-semibold tracking-wide mb-6">
                <School size={16} />
                <span>SIOLANI • SISTEM INFORMASI OLAH NILAI</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-snug mb-3">
                {schoolData.namaSekolah}
              </h1>
              <p className="text-blue-100 text-sm leading-relaxed mb-6">
                Platform terpadu pengelolaan data akademik, pemetaan rombel, pengolahan nilai PH
                (1–10), PTS, dan PSAS berbasis bobot, hingga rekapitulasi analisis nilai akhir
                sekolah.
              </p>

              <div className="bg-white/10 border border-white/15 rounded-2xl p-4 space-y-2.5 text-xs">
                <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                  <Sparkles size={15} />
                  <span>Mulai Cepat / Uji Coba Alur Flowchart</span>
                </div>
                <p className="text-blue-100 leading-relaxed">
                  Belum ada data di database? Klik tombol di bawah untuk mengisi otomatis data
                  sekolah, murid, kelas, mata pelajaran, mapping KKTP, nilai contoh, dan akun
                  untuk semua Role.
                </p>
                <button
                  type="button"
                  disabled={isInitializingSeed}
                  onClick={seedDemoSchoolData}
                  className="w-full py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold transition shadow-md flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <Sparkles size={16} />
                  <span>
                    {isInitializingSeed
                      ? 'Menyiapkan Data Sekolah...'
                      : 'Inisialisasi Data Contoh Sekolah (1-Klik)'}
                  </span>
                </button>
              </div>
            </div>

            {/* Tombol Login Cepat Bila Akun Sudah Ada */}
            {accounts.length > 0 && (
              <div className="mt-6 pt-5 border-t border-white/15">
                <p className="text-[11px] uppercase tracking-wider text-blue-200 font-semibold mb-2.5">
                  Masuk Cepat Sesuai Role (Akun Terdaftar):
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {accounts.slice(0, 4).map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => loginAsUser(acc)}
                      className="text-left p-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/10 transition"
                    >
                      <div className="text-xs font-bold text-white truncate">{acc.role}</div>
                      <div className="text-[11px] text-blue-200 truncate">{acc.nama}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Panel Kanan: Form Login */}
          <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center">
            <div className="mb-6">
              <span className="inline-block px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 text-xs font-semibold mb-2">
                {canUseFirestore
                  ? `Terhubung Firebase (${activeProjectId})`
                  : firestoreBlocked
                  ? `Mode Lokal • ${firebaseNote || 'Fallback Firestore'}`
                  : 'Mode Penyimpanan Lokal'}
              </span>
              <h2 className="text-2xl font-bold text-slate-900">Masuk ke SIOLANI</h2>
              <p className="text-sm text-slate-500 mt-1">
                Gunakan akun Administrator, Guru Kelas, Guru Mata Pelajaran, atau Kepala Sekolah.
              </p>
            </div>

            {loginError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle size={16} className="shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Username
                </label>
                <input
                  type="text"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="Contoh: admin / guru / gurumapel / kepsek"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Masukkan password akun"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm shadow-sm transition flex items-center justify-center gap-2"
              >
                <KeyRound size={17} />
                <span>Masuk Sistem</span>
              </button>
            </form>

            <div className="mt-6 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
              <div className="font-semibold text-slate-800">Panduan Login Default:</div>
              <div>
                • Akun bawaan <strong>Administrator</strong> dapat masuk dengan username{' '}
                <code className="px-1 bg-slate-200 rounded">admin</code> & password{' '}
                <code className="px-1 bg-slate-200 rounded">admin123</code> (selama belum diganti
                di menu Data Akun).
              </div>
              <div>
                • Setelah klik <strong>Inisialisasi Data Contoh</strong>, password akun contoh
                adalah <code className="px-1.5 py-0.5 bg-slate-200 rounded">123</code> (username:{' '}
                <code className="px-1 bg-slate-200 rounded">admin</code>,{' '}
                <code className="px-1 bg-slate-200 rounded">guru</code>,{' '}
                <code className="px-1 bg-slate-200 rounded">gurumapel</code>,{' '}
                <code className="px-1 bg-slate-200 rounded">kepsek</code>).
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // LAYOUT UTAMA APLIKASI (SETELAH LOGIN)
  // ============================================================================
  return (
    <div className="min-h-screen bg-slate-100 text-slate-800 flex flex-col">
      {/* CSS Khusus Cetak Laporan */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-report-area, #printable-report-area * {
            visibility: visible;
          }
          #printable-report-area {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            background: white !important;
            padding: 12px !important;
            box-shadow: none !important;
            border: none !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`no-print fixed top-4 right-4 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg text-sm font-medium text-white ${
            toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
          }`}
        >
          {toast.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Modal Konfirmasi Custom (Pengganti window.confirm) */}
      {confirmModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900 mb-2">{confirmModal.title}</h3>
            <p className="text-sm text-slate-600 mb-6">{confirmModal.message}</p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  confirmModal.onConfirm();
                  setConfirmModal(null);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-sm font-semibold text-white"
              >
                Ya, Lanjutkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Header Bar */}
      <header className="no-print bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-extrabold shadow-sm">
              <School size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-slate-900 tracking-tight text-base sm:text-lg">
                  SIOLANI
                </span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {currentUser.role}
                </span>
              </div>
              <p className="text-xs text-slate-500 truncate max-w-[240px] sm:max-w-md">
                {schoolData.namaSekolah}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Pemilih Tahun Pelajaran (Root / Parent Data) */}
            <div className="flex items-center gap-1.5 bg-slate-100 border border-slate-200 rounded-xl px-3 py-1.5">
              <Calendar size={15} className="text-indigo-600 shrink-0" />
              <select
                value={selectedTahun}
                onChange={(e) => {
                  setHasManualTahunChange(true);
                  setSelectedTahun(e.target.value);
                }}
                className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
                title="Tahun Pelajaran Aktif"
              >
                {(schoolData.daftarTahunPelajaran || [schoolData.tahunPelajaranAktif]).map(
                  (tp) => (
                    <option key={tp} value={tp}>
                      {tp}
                    </option>
                  )
                )}
              </select>
            </div>

            <div className="hidden md:block text-right">
              <div className="text-xs font-bold text-slate-800">{currentUser.nama}</div>
              <div className="text-[11px] text-slate-500">NIP: {currentUser.nip || '-'}</div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <LogOut size={15} />
              <span>Keluar</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="bg-slate-50 border-t border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex overflow-x-auto gap-1.5 py-2">
            {navigationMenus.map((menu) => {
              const IconComp = menu.icon;
              const isActive = activeTab === menu.id;
              return (
                <button
                  key={menu.id}
                  type="button"
                  onClick={() => setActiveTab(menu.id)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  <IconComp size={15} />
                  <span>{menu.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'admin_school' && (
          <AdminSchoolModule schoolData={schoolData} onSave={saveSchoolData} />
        )}

        {activeTab === 'admin_students' && (
          <AdminStudentsModule
            students={students}
            onUpsert={(data, id) => upsertItem('students', data, id)}
            onBatchUpsert={(list) => batchUpsertItems('students', list)}
            onDelete={(id) => deleteItem('students', id)}
            showToast={showToast}
            setConfirmModal={setConfirmModal}
          />
        )}

        {activeTab === 'admin_classes' && (
          <AdminClassesModule
            classes={classes}
            onUpsert={(data, id) => upsertItem('classes', data, id)}
            onBatchUpsert={(list) => batchUpsertItems('classes', list)}
            onDelete={(id) => deleteItem('classes', id)}
            showToast={showToast}
            setConfirmModal={setConfirmModal}
          />
        )}

        {activeTab === 'admin_subjects' && (
          <AdminSubjectsModule
            subjects={subjects}
            onUpsert={(data, id) => upsertItem('subjects', data, id)}
            onBatchUpsert={(list) => batchUpsertItems('subjects', list)}
            onDelete={(id) => deleteItem('subjects', id)}
            showToast={showToast}
            setConfirmModal={setConfirmModal}
          />
        )}

        {activeTab === 'admin_accounts' && (
          <AdminAccountsModule
            accounts={accounts}
            onUpsert={(data, id) => upsertItem('accounts', data, id)}
            onBatchUpsert={(list) => batchUpsertItems('accounts', list)}
            onDelete={(id) => deleteItem('accounts', id)}
            showToast={showToast}
            setConfirmModal={setConfirmModal}
          />
        )}

        {activeTab === 'admin_map_students' && (
          <AdminStudentMappingModule
            selectedTahun={selectedTahun}
            students={students}
            classes={classes}
            studentMappings={studentMappings}
            onBatchUpsert={(list) => batchUpsertItems('studentMappings', list)}
            onDelete={(id) => deleteItem('studentMappings', id)}
            showToast={showToast}
            setConfirmModal={setConfirmModal}
          />
        )}

        {activeTab === 'admin_map_subjects' && (
          <AdminSubjectMappingModule
            selectedTahun={selectedTahun}
            classes={classes}
            subjects={subjects}
            accounts={accounts}
            subjectMappings={subjectMappings}
            onUpsert={(data, id) => upsertItem('subjectMappings', data, id)}
            onDelete={(id) => deleteItem('subjectMappings', id)}
            showToast={showToast}
            setConfirmModal={setConfirmModal}
          />
        )}

        {activeTab === 'teacher_grades' && (
          <TeacherGradeEntryModule
            currentUser={currentUser}
            selectedTahun={selectedTahun}
            schoolData={schoolData}
            classes={classes}
            subjects={subjects}
            students={students}
            studentMappings={studentMappings}
            subjectMappings={subjectMappings}
            grades={grades}
            onBatchUpsertGrades={(list) => batchUpsertItems('grades', list)}
            onSaveWeights={(weights) => saveSchoolData(weights)}
            showToast={showToast}
          />
        )}

        {activeTab === 'teacher_recap' && (
          <RecapAndAnalysisModule
            mode="teacher"
            currentUser={currentUser}
            selectedTahun={selectedTahun}
            schoolData={schoolData}
            classes={classes}
            subjects={subjects}
            students={students}
            accounts={accounts}
            studentMappings={studentMappings}
            subjectMappings={subjectMappings}
            grades={grades}
            showToast={showToast}
          />
        )}

        {activeTab === 'ks_recap' && (
          <RecapAndAnalysisModule
            mode="ks"
            currentUser={currentUser}
            selectedTahun={selectedTahun}
            schoolData={schoolData}
            classes={classes}
            subjects={subjects}
            students={students}
            accounts={accounts}
            studentMappings={studentMappings}
            subjectMappings={subjectMappings}
            grades={grades}
            showToast={showToast}
          />
        )}
      </main>
    </div>
  );
}

// ============================================================================
// MODUL 1: ADMINISTRATOR - DATA SEKOLAH, KEPALA SEKOLAH, AKADEMIK & BOBOT NILAI
// ============================================================================
function AdminSchoolModule({ schoolData, onSave }) {
  const [form, setForm] = useState(schoolData);
  const [newTahun, setNewTahun] = useState('');

  useEffect(() => {
    setForm(schoolData);
  }, [schoolData]);

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleAddTahun = () => {
    const trimmed = newTahun.trim();
    if (!trimmed) return;
    const existing = form.daftarTahunPelajaran || [];
    if (!existing.includes(trimmed)) {
      setForm((prev) => ({
        ...prev,
        daftarTahunPelajaran: [...existing, trimmed],
        tahunPelajaranAktif: trimmed
      }));
    }
    setNewTahun('');
  };

  const totalBobot =
    Number(form.bobotPh || 0) + Number(form.bobotPts || 0) + Number(form.bobotPsas || 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    await onSave({
      ...form,
      bobotPh: Number(form.bobotPh || 0),
      bobotPts: Number(form.bobotPts || 0),
      bobotPsas: Number(form.bobotPsas || 0)
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Identitas Sekolah & Kepala Sekolah
            </h2>
            <p className="text-xs text-slate-500">
              Data ini ditampilkan pada Kop Surat Laporan Nilai & Ekspor Excel resmi.
            </p>
          </div>
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-2 shadow-sm"
          >
            <Save size={16} />
            <span>Simpan Pengaturan</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Pemda</label>
            <input
              type="text"
              value={form.namaPemda || ''}
              onChange={(e) => handleChange('namaPemda', e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Dinas</label>
            <input
              type="text"
              value={form.namaDinas || ''}
              onChange={(e) => handleChange('namaDinas', e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Sekolah</label>
            <input
              type="text"
              value={form.namaSekolah || ''}
              onChange={(e) => handleChange('namaSekolah', e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Alamat Sekolah
            </label>
            <input
              type="text"
              value={form.alamat || ''}
              onChange={(e) => handleChange('alamat', e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">NPSN</label>
            <input
              type="text"
              value={form.npsn || ''}
              onChange={(e) => handleChange('npsn', e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">NSS</label>
            <input
              type="text"
              value={form.nss || ''}
              onChange={(e) => handleChange('nss', e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Telepon & Email
            </label>
            <input
              type="text"
              value={form.telpEmail || ''}
              onChange={(e) => handleChange('telpEmail', e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                URL Logo Pemda
              </label>
              <input
                type="text"
                value={form.urlLogoPemda || ''}
                onChange={(e) => handleChange('urlLogoPemda', e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                URL Logo Sekolah
              </label>
              <input
                type="text"
                value={form.urlLogoSekolah || ''}
                onChange={(e) => handleChange('urlLogoSekolah', e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Kepala Sekolah
            </label>
            <input
              type="text"
              value={form.namaKepsek || ''}
              onChange={(e) => handleChange('namaKepsek', e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              NIP Kepala Sekolah
            </label>
            <input
              type="text"
              value={form.nipKepsek || ''}
              onChange={(e) => handleChange('nipKepsek', e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
        </div>
      </div>

      {/* Data Akademik (Root Data: Tahun Pelajaran) & Pembobotan Nilai */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <h3 className="text-base font-bold text-slate-900">
            Data Akademik (Root Data: Tahun Pelajaran)
          </h3>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tahun Pelajaran Default / Aktif
            </label>
            <select
              value={form.tahunPelajaranAktif || ''}
              onChange={(e) => handleChange('tahunPelajaranAktif', e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {(form.daftarTahunPelajaran || []).map((tp) => (
                <option key={tp} value={tp}>
                  {tp}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tambah Tahun Pelajaran Baru
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newTahun}
                onChange={(e) => setNewTahun(e.target.value)}
                placeholder="Contoh: 2026/2027 - Semester Genap"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <button
                type="button"
                onClick={handleAddTahun}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                Tambah
              </button>
            </div>
          </div>
        </div>

        {/* Pengaturan Pembobotan Nilai PH, PTS & PSAS */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Pembobotan Komponen Nilai (%)
              </h3>
              <p className="text-xs text-slate-500">
                Digunakan untuk menghitung Nilai Akhir dari Rata PH, PTS, dan PSAS.
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                totalBobot === 100
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
            >
              Total: {totalBobot}%
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bobot Rata PH (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={form.bobotPh ?? 50}
                onChange={(e) => handleChange('bobotPh', Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bobot PTS (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={form.bobotPts ?? 25}
                onChange={(e) => handleChange('bobotPts', Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bobot PSAS (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={form.bobotPsas ?? 25}
                onChange={(e) => handleChange('bobotPsas', Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs text-slate-500">Preset Cepat:</span>
            <button
              type="button"
              onClick={() =>
                setForm((p) => ({ ...p, bobotPh: 50, bobotPts: 25, bobotPsas: 25 }))
              }
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
            >
              50% : 25% : 25%
            </button>
            <button
              type="button"
              onClick={() =>
                setForm((p) => ({ ...p, bobotPh: 40, bobotPts: 30, bobotPsas: 30 }))
              }
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
            >
              40% : 30% : 30%
            </button>
            <button
              type="button"
              onClick={() =>
                setForm((p) => ({ ...p, bobotPh: 60, bobotPts: 20, bobotPsas: 20 }))
              }
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
            >
              60% : 20% : 20%
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

// ============================================================================
// MODUL 2: ADMINISTRATOR - DATA MURID (INPUT + IMPORT CSV)
// ============================================================================
function AdminStudentsModule({
  students,
  onUpsert,
  onBatchUpsert,
  onDelete,
  showToast,
  setConfirmModal
}) {
  const [nis, setNis] = useState('');
  const [nisn, setNisn] = useState('');
  const [nama, setNama] = useState('');
  const [lp, setLp] = useState('L');
  const [editingId, setEditingId] = useState(null);
  const [search, setSearch] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!nis.trim() || !nama.trim()) {
      showToast('NIS dan Nama Murid wajib diisi.', 'error');
      return;
    }
    await onUpsert({ nis: nis.trim(), nisn: nisn.trim(), nama: nama.trim(), lp }, editingId);
    showToast(editingId ? 'Data murid diperbarui.' : 'Data murid ditambahkan.');
    setNis('');
    setNisn('');
    setNama('');
    setLp('L');
    setEditingId(null);
  };

  const handleEdit = (s) => {
    setEditingId(s.id);
    setNis(s.nis || '');
    setNisn(s.nisn || '');
    setNama(s.nama || '');
    setLp(s.lp || 'L');
  };

  const handleCsvUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (evt) => {
      const rows = parseCsvText(String(evt.target?.result || ''));
      const mapped = rows
        .filter((r) => r.nis && r.nama)
        .map((r) => ({
          nis: r.nis,
          nisn: r.nisn || '',
          nama: r.nama,
          lp: (r.lp || r['l/p'] || 'L').toUpperCase().startsWith('P') ? 'P' : 'L'
        }));
      if (mapped.length === 0) {
        showToast('Format CSV tidak valid. Pastikan kolom: nis,nisn,nama,lp', 'error');
        return;
      }
      await onBatchUpsert(mapped);
      showToast(`Berhasil mengimpor ${mapped.length} data murid!`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const filtered = useMemo(() => {
    const matched = students.filter(
      (s) =>
        s.nama?.toLowerCase().includes(search.toLowerCase()) ||
        s.nis?.toLowerCase().includes(search.toLowerCase()) ||
        s.nisn?.toLowerCase().includes(search.toLowerCase())
    );
    return sortStudentsAZ(matched);
  }, [students, search]);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Data Murid</h2>
            <p className="text-xs text-slate-500">
              Kelola biodata induk murid (NIS, NISN, Nama, L/P) atau impor massal via CSV.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadCsvTemplate(
                  'template_murid_siolani.csv',
                  ['nis', 'nisn', 'nama', 'lp'],
                  [
                    ['2025101', '0139988771', 'Nadia Kusuma', 'P'],
                    ['2025102', '0139988772', 'Rama Hidayat', 'L']
                  ]
                )
              }
              className="px-3 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5"
            >
              <Download size={14} />
              <span>Template CSV</span>
            </button>
            <label className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
              <Upload size={14} />
              <span>Import CSV Murid</span>
              <input type="file" accept=".csv" onChange={handleCsvUpload} className="hidden" />
            </label>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-5 gap-3">
          <input
            type="text"
            value={nis}
            onChange={(e) => setNis(e.target.value)}
            placeholder="NIS *"
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <input
            type="text"
            value={nisn}
            onChange={(e) => setNisn(e.target.value)}
            placeholder="NISN"
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <input
            type="text"
            value={nama}
            onChange={(e) => setNama(e.target.value)}
            placeholder="Nama Lengkap Murid *"
            className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <div className="flex gap-2">
            <select
              value={lp}
              onChange={(e) => setLp(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="L">L</option>
              <option value="P">P</option>
            </select>
            <button
              type="submit"
              className="flex-1 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Plus size={15} />
              <span>{editingId ? 'Update' : 'Simpan'}</span>
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setNis('');
                  setNisn('');
                  setNama('');
                }}
                className="px-2.5 py-2 rounded-xl border border-slate-300 text-slate-600"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <span className="text-xs font-semibold text-slate-600">
            Total Murid Terdaftar: <strong>{students.length}</strong>
          </span>
          <div className="relative w-full sm:w-64">
            <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari NIS / NISN / Nama..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
                <th className="py-3 px-3">No</th>
                <th className="py-3 px-3">NIS</th>
                <th className="py-3 px-3">NISN</th>
                <th className="py-3 px-3">Nama Murid</th>
                <th className="py-3 px-3">L/P</th>
                <th className="py-3 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((s, idx) => (
                <tr key={s.id} className="hover:bg-slate-50/80">
                  <td className="py-2.5 px-3 text-slate-500">{idx + 1}</td>
                  <td className="py-2.5 px-3 font-medium">{s.nis}</td>
                  <td className="py-2.5 px-3 text-slate-600">{s.nisn || '-'}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-900">{s.nama}</td>
                  <td className="py-2.5 px-3">{s.lp}</td>
                  <td className="py-2.5 px-3 text-right space-x-1">
                    <button
                      type="button"
                      onClick={() => handleEdit(s)}
                      className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50"
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmModal({
                          title: 'Hapus Data Murid',
                          message: `Yakin ingin menghapus data murid "${s.nama}"?`,
                          onConfirm: () => {
                            onDelete(s.id);
                            showToast('Data murid dihapus.');
                          }
                        })
                      }
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan="6" className="py-8 text-center text-xs text-slate-400">
                    Belum ada data murid. Silakan tambah manual atau impor dari file CSV.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// MODUL 3: ADMINISTRATOR - DATA KELAS
// ============================================================================
function AdminClassesModule({
  classes,
  onUpsert,
  onBatchUpsert,
  onDelete,
  showToast,
  setConfirmModal
}) {
  const [kodeKelas, setKodeKelas] = useState('');
  const [tingkatKelas, setTingkatKelas] = useState('');
  const [namaKelas, setNamaKelas] = useState('');
  const [editingId, setEditingId] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!kodeKelas.trim() || !namaKelas.trim()) {
      showToast('Kode Kelas dan Nama Kelas wajib diisi.', 'error');
      return;
    }
    await onUpsert(
      {
        kodeKelas: kodeKelas.trim(),
        tingkatKelas: tingkatKelas.trim(),
        namaKelas: namaKelas.trim()
      },
      editingId
    );
    showToast(editingId ? 'Data kelas diperbarui.' : 'Data kelas ditambahkan.');
    setKodeKelas('');
    setTingkatKelas('');
    setNamaKelas('');
    setEditingId(null);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900 mb-1">Data Kelas</h2>
        <p className="text-xs text-slate-500 mb-4">
          Input Kode Kelas, Tingkat Kelas, dan Nama Kelas (Rombongan Belajar).
        </p>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            type="text"
            value={kodeKelas}
            onChange={(e) => setKodeKelas(e.target.value)}
            placeholder="Kode Kelas (mis: KLS-5A)"
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <input
            type="text"
            value={tingkatKelas}
            onChange={(e) => setTingkatKelas(e.target.value)}
            placeholder="Tingkat (mis: 5 / VII / X)"
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <input
            type="text"
            value={namaKelas}
            onChange={(e) => setNamaKelas(e.target.value)}
            placeholder="Nama Kelas (mis: Kelas 5A)"
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Plus size={15} />
              <span>{editingId ? 'Update' : 'Simpan Kelas'}</span>
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setKodeKelas('');
                  setTingkatKelas('');
                  setNamaKelas('');
                }}
                className="px-3 py-2 rounded-xl border border-slate-300"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
              <th className="py-3 px-3">No</th>
              <th className="py-3 px-3">Kode Kelas</th>
              <th className="py-3 px-3">Tingkat Kelas</th>
              <th className="py-3 px-3">Nama Kelas</th>
              <th className="py-3 px-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {classes.map((c, idx) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 text-slate-500">{idx + 1}</td>
                <td className="py-2.5 px-3 font-medium">{c.kodeKelas}</td>
                <td className="py-2.5 px-3">{c.tingkatKelas}</td>
                <td className="py-2.5 px-3 font-semibold text-slate-900">{c.namaKelas}</td>
                <td className="py-2.5 px-3 text-right space-x-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(c.id);
                      setKodeKelas(c.kodeKelas);
                      setTingkatKelas(c.tingkatKelas);
                      setNamaKelas(c.namaKelas);
                    }}
                    className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50"
                  >
                    <Edit3 size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmModal({
                        title: 'Hapus Data Kelas',
                        message: `Yakin menghapus "${c.namaKelas}"?`,
                        onConfirm: () => {
                          onDelete(c.id);
                          showToast('Data kelas dihapus.');
                        }
                      })
                    }
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            ))}
            {classes.length === 0 && (
              <tr>
                <td colSpan="5" className="py-8 text-center text-xs text-slate-400">
                  Belum ada data kelas.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// MODUL 4: ADMINISTRATOR - DATA MATA PELAJARAN
// ============================================================================
function AdminSubjectsModule({ subjects, onUpsert, onDelete, showToast, setConfirmModal }) {
  const [kodeMapel, setKodeMapel] = useState('');
  const [namaMapel, setNamaMapel] = useState('');
  const [editingId, setEditingId] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!kodeMapel.trim() || !namaMapel.trim()) {
      showToast('Kode dan Nama Mata Pelajaran wajib diisi.', 'error');
      return;
    }
    await onUpsert({ kodeMapel: kodeMapel.trim(), namaMapel: namaMapel.trim() }, editingId);
    showToast(editingId ? 'Mata pelajaran diperbarui.' : 'Mata pelajaran ditambahkan.');
    setKodeMapel('');
    setNamaMapel('');
    setEditingId(null);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900 mb-1">Data Mata Pelajaran</h2>
        <p className="text-xs text-slate-500 mb-4">
          Input Kode Mata Pelajaran dan Nama Mata Pelajaran sesuai struktur kurikulum.
        </p>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={kodeMapel}
            onChange={(e) => setKodeMapel(e.target.value)}
            placeholder="Kode Mata Pelajaran (mis: MTK)"
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <input
            type="text"
            value={namaMapel}
            onChange={(e) => setNamaMapel(e.target.value)}
            placeholder="Nama Mata Pelajaran (mis: Matematika)"
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Plus size={15} />
              <span>{editingId ? 'Update' : 'Simpan Mapel'}</span>
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setKodeMapel('');
                  setNamaMapel('');
                }}
                className="px-3 py-2 rounded-xl border border-slate-300"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
              <th className="py-3 px-3">No</th>
              <th className="py-3 px-3">Kode Mapel</th>
              <th className="py-3 px-3">Nama Mata Pelajaran</th>
              <th className="py-3 px-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {subjects.map((sub, idx) => (
              <tr key={sub.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 text-slate-500">{idx + 1}</td>
                <td className="py-2.5 px-3 font-medium">{sub.kodeMapel}</td>
                <td className="py-2.5 px-3 font-semibold text-slate-900">{sub.namaMapel}</td>
                <td className="py-2.5 px-3 text-right space-x-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(sub.id);
                      setKodeMapel(sub.kodeMapel);
                      setNamaMapel(sub.namaMapel);
                    }}
                    className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50"
                  >
                    <Edit3 size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmModal({
                        title: 'Hapus Mata Pelajaran',
                        message: `Yakin menghapus "${sub.namaMapel}"?`,
                        onConfirm: () => {
                          onDelete(sub.id);
                          showToast('Mata pelajaran dihapus.');
                        }
                      })
                    }
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            ))}
            {subjects.length === 0 && (
              <tr>
                <td colSpan="4" className="py-8 text-center text-xs text-slate-400">
                  Belum ada data mata pelajaran.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// MODUL 5: ADMINISTRATOR - DATA AKUN PENGGUNA
// ============================================================================
function AdminAccountsModule({ accounts, onUpsert, onDelete, showToast, setConfirmModal }) {
  const [nama, setNama] = useState('');
  const [nip, setNip] = useState('');
  const [role, setRole] = useState('Guru Kelas');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [editingId, setEditingId] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!nama.trim() || !username.trim() || !password.trim()) {
      showToast('Nama, Username, dan Password wajib diisi.', 'error');
      return;
    }
    await onUpsert(
      {
        nama: nama.trim(),
        nip: nip.trim(),
        role,
        username: username.trim(),
        password: password.trim()
      },
      editingId
    );
    showToast(editingId ? 'Data akun diperbarui.' : 'Akun baru ditambahkan.');
    setNama('');
    setNip('');
    setRole('Guru Kelas');
    setUsername('');
    setPassword('');
    setEditingId(null);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900 mb-1">Data Akun Pengguna</h2>
        <p className="text-xs text-slate-500 mb-4">
          Kelola akun untuk Role: Guru Kelas, Guru Mata Pelajaran, KS (Kepala Sekolah), dan
          Administrator.
        </p>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <input
            type="text"
            value={nama}
            onChange={(e) => setNama(e.target.value)}
            placeholder="Nama Lengkap & Gelar *"
            className="lg:col-span-2 px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <input
            type="text"
            value={nip}
            onChange={(e) => setNip(e.target.value)}
            placeholder="NIP"
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="Guru Kelas">Guru Kelas</option>
            <option value="Guru Mata Pelajaran">Guru Mata Pelajaran</option>
            <option value="KS">KS (Kepala Sekolah)</option>
            <option value="Administrator">Administrator</option>
          </select>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username *"
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password *"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shrink-0"
            >
              {editingId ? 'Update' : 'Simpan'}
            </button>
          </div>
        </form>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
              <th className="py-3 px-3">No</th>
              <th className="py-3 px-3">Nama</th>
              <th className="py-3 px-3">NIP</th>
              <th className="py-3 px-3">Role</th>
              <th className="py-3 px-3">Username</th>
              <th className="py-3 px-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {accounts.map((acc, idx) => (
              <tr key={acc.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 text-slate-500">{idx + 1}</td>
                <td className="py-2.5 px-3 font-semibold text-slate-900">{acc.nama}</td>
                <td className="py-2.5 px-3 text-slate-600">{acc.nip || '-'}</td>
                <td className="py-2.5 px-3">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700">
                    {acc.role}
                  </span>
                </td>
                <td className="py-2.5 px-3 font-mono text-xs">{acc.username}</td>
                <td className="py-2.5 px-3 text-right space-x-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(acc.id);
                      setNama(acc.nama);
                      setNip(acc.nip || '');
                      setRole(acc.role);
                      setUsername(acc.username);
                      setPassword(acc.password);
                    }}
                    className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50"
                  >
                    <Edit3 size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmModal({
                        title: 'Hapus Akun',
                        message: `Yakin menghapus akun "${acc.nama}"?`,
                        onConfirm: () => {
                          onDelete(acc.id);
                          showToast('Akun dihapus.');
                        }
                      })
                    }
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// MODUL 6: ADMINISTRATOR - MAPPING SISWA & KELAS
// ============================================================================
function AdminStudentMappingModule({
  selectedTahun,
  students,
  classes,
  studentMappings,
  onBatchUpsert,
  onDelete,
  showToast
}) {
  const [targetClassId, setTargetClassId] = useState('');
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);

  useEffect(() => {
    if (classes.length > 0 && !targetClassId) {
      setTargetClassId(classes[0].id);
    }
  }, [classes, targetClassId]);

  const yearMappings = useMemo(
    () => studentMappings.filter((m) => m.tahunPelajaran === selectedTahun),
    [studentMappings, selectedTahun]
  );

  const mappedStudentIds = useMemo(
    () => new Set(yearMappings.map((m) => m.studentId)),
    [yearMappings]
  );

  const unmappedStudents = useMemo(
    () => sortStudentsAZ(students.filter((s) => !mappedStudentIds.has(s.id))),
    [students, mappedStudentIds]
  );

  const studentsInTargetClass = useMemo(() => {
    return yearMappings
      .filter((m) => m.classId === targetClassId)
      .map((m) => ({
        mappingId: m.id,
        student: students.find((s) => s.id === m.studentId)
      }))
      .filter((x) => x.student)
      .sort((a, b) =>
        (a.student?.nama || '').localeCompare(b.student?.nama || '', 'id', {
          sensitivity: 'base'
        })
      );
  }, [yearMappings, targetClassId, students]);

  const toggleStudentCheck = (id) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAssignSelected = async () => {
    if (!targetClassId) {
      showToast('Pilih kelas tujuan terlebih dahulu.', 'error');
      return;
    }
    if (selectedStudentIds.length === 0) {
      showToast('Centang minimal satu siswa yang belum memiliki kelas.', 'error');
      return;
    }

    const items = selectedStudentIds.map((studentId) => ({
      id: sanitizeDocId(`smap_${selectedTahun}_${studentId}`),
      tahunPelajaran: selectedTahun,
      studentId,
      classId: targetClassId
    }));

    await onBatchUpsert(items);
    setSelectedStudentIds([]);
    showToast(`${items.length} siswa berhasil dipetakan ke kelas!`);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Mapping Siswa dan Kelas</h2>
            <p className="text-xs text-slate-500">
              Tahun Pelajaran: <strong>{selectedTahun}</strong> • Petakan siswa ke dalam
              rombongan belajar.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-700">Kelas Tujuan:</label>
            <select
              value={targetClassId}
              onChange={(e) => setTargetClassId(e.target.value)}
              className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-semibold bg-white"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.namaKelas} ({c.kodeKelas})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Kolom Kiri: Siswa Belum Punya Kelas */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900">
              Siswa Belum Terpetakan ({unmappedStudents.length})
            </h3>
            <button
              type="button"
              onClick={handleAssignSelected}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
            >
              Masukkan ke Kelas ({selectedStudentIds.length})
            </button>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {unmappedStudents.map((s) => (
              <label
                key={s.id}
                className="flex items-center gap-3 p-3 hover:bg-slate-50 cursor-pointer text-sm"
              >
                <input
                  type="checkbox"
                  checked={selectedStudentIds.includes(s.id)}
                  onChange={() => toggleStudentCheck(s.id)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <div className="flex-1">
                  <div className="font-semibold text-slate-900">{s.nama}</div>
                  <div className="text-xs text-slate-500">
                    NIS: {s.nis} • {s.lp}
                  </div>
                </div>
              </label>
            ))}
            {unmappedStudents.length === 0 && (
              <div className="p-8 text-center text-xs text-slate-400">
                Semua siswa sudah terpetakan ke kelas pada tahun pelajaran ini.
              </div>
            )}
          </div>
        </div>

        {/* Kolom Kanan: Anggota Kelas Terpilih */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 mb-4">
            Anggota Rombel Terpilih ({studentsInTargetClass.length} Siswa)
          </h3>

          <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {studentsInTargetClass.map(({ mappingId, student }, idx) => (
              <div key={mappingId} className="flex items-center justify-between p-3 text-sm">
                <div>
                  <span className="text-xs text-slate-400 mr-2">{idx + 1}.</span>
                  <span className="font-semibold text-slate-900">{student.nama}</span>
                  <span className="text-xs text-slate-500 ml-2">({student.nis})</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onDelete(mappingId);
                    showToast(`${student.nama} dikeluarkan dari kelas.`);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold"
                >
                  Keluarkan
                </button>
              </div>
            ))}
            {studentsInTargetClass.length === 0 && (
              <div className="p-8 text-center text-xs text-slate-400">
                Belum ada siswa di kelas ini.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// MODUL 7: ADMINISTRATOR - MAPPING MATA PELAJARAN, KELAS, KKTP & GURU
// ============================================================================
function AdminSubjectMappingModule({
  selectedTahun,
  classes,
  subjects,
  accounts,
  subjectMappings,
  onUpsert,
  onDelete,
  showToast,
  setConfirmModal
}) {
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [kktp, setKktp] = useState(75);
  const [teacherId, setTeacherId] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [filterClassId, setFilterClassId] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const teachers = useMemo(
    () =>
      accounts.filter((a) => a.role === 'Guru Kelas' || a.role === 'Guru Mata Pelajaran'),
    [accounts]
  );

  useEffect(() => {
    if (!editingId) {
      if (classes.length > 0 && !classId) setClassId(classes[0].id);
      if (subjects.length > 0 && !subjectId) setSubjectId(subjects[0].id);
      if (teachers.length > 0 && !teacherId) setTeacherId(teachers[0].id);
    }
  }, [classes, subjects, teachers, classId, subjectId, teacherId, editingId]);

  const resetForm = () => {
    setEditingId(null);
    setKktp(75);
    if (classes.length > 0) setClassId(classes[0].id);
    if (subjects.length > 0) setSubjectId(subjects[0].id);
    if (teachers.length > 0) setTeacherId(teachers[0].id);
  };

  const handleEditMapping = (mappingItem) => {
    setEditingId(mappingItem.id);
    setClassId(mappingItem.classId || '');
    setSubjectId(mappingItem.subjectId || '');
    setKktp(mappingItem.kktp ?? 75);
    setTeacherId(mappingItem.teacherId || '');
  };

  const handleSubmitMapping = async (e) => {
    e.preventDefault();
    if (!classId || !subjectId || !teacherId) {
      showToast('Pilih Kelas, Mata Pelajaran, dan Guru Pengampu.', 'error');
      return;
    }

    const numericKktp = Number(kktp);
    if (Number.isNaN(numericKktp) || numericKktp < 0 || numericKktp > 100) {
      showToast('Nilai KKTP harus berada di antara 0 sampai 100.', 'error');
      return;
    }

    const targetId = sanitizeDocId(`mmap_${selectedTahun}_${classId}_${subjectId}`);

    // Jika sedang mengedit dan kelas/mapel diubah sehingga ID berubah, hapus dokumen lama agar tidak ganda
    if (editingId && editingId !== targetId) {
      await onDelete(editingId);
    }

    await onUpsert(
      {
        tahunPelajaran: selectedTahun,
        classId,
        subjectId,
        kktp: numericKktp,
        teacherId
      },
      targetId
    );

    showToast(
      editingId
        ? 'Mapping Mata Pelajaran, KKTP & Guru berhasil diperbarui!'
        : 'Mapping Mata Pelajaran, KKTP & Guru berhasil ditambahkan!'
    );
    resetForm();
  };

  const handleDeleteMapping = (mappingItem, className, subjectName) => {
    const executeDelete = async () => {
      await onDelete(mappingItem.id);
      if (editingId === mappingItem.id) {
        resetForm();
      }
      showToast('Mapping mata pelajaran dihapus.');
    };

    if (setConfirmModal) {
      setConfirmModal({
        title: 'Hapus Mapping Mata Pelajaran',
        message: `Yakin ingin menghapus mapping "${subjectName}" pada kelas "${className}"?`,
        onConfirm: executeDelete
      });
    } else {
      executeDelete();
    }
  };

  const yearMappings = useMemo(() => {
    return subjectMappings
      .filter((m) => m.tahunPelajaran === selectedTahun)
      .filter((m) => (filterClassId === 'ALL' ? true : m.classId === filterClassId))
      .filter((m) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        const cls = classes.find((c) => c.id === m.classId);
        const sub = subjects.find((s) => s.id === m.subjectId);
        const tch = accounts.find((a) => a.id === m.teacherId);
        return (
          (cls?.namaKelas || '').toLowerCase().includes(q) ||
          (sub?.namaMapel || '').toLowerCase().includes(q) ||
          (sub?.kodeMapel || '').toLowerCase().includes(q) ||
          (tch?.nama || '').toLowerCase().includes(q)
        );
      });
  }, [subjectMappings, selectedTahun, filterClassId, searchQuery, classes, subjects, accounts]);

  return (
    <div className="space-y-6">
      {/* Form Create & Update Mapping */}
      <div
        className={`bg-white rounded-2xl border p-6 shadow-sm transition ${
          editingId ? 'border-indigo-400 ring-2 ring-indigo-100' : 'border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <h2 className="text-lg font-bold text-slate-900">
            {editingId
              ? 'Edit Mapping Mata Pelajaran, Kelas, KKTP & Guru'
              : 'Mapping Mata Pelajaran, Kelas, KKTP & Guru'}
          </h2>
          {editingId && (
            <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold">
              Mode Edit Aktif
            </span>
          )}
        </div>
        <p className="text-xs text-slate-500 mb-4">
          Tahun Pelajaran: <strong>{selectedTahun}</strong> • Kelola pemetaan mata pelajaran per
          kelas, batas ketuntasan (KKTP), dan guru pengampu (Create, Read, Update, Delete).
        </p>

        <form onSubmit={handleSubmitMapping} className="grid grid-cols-1 sm:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Kelas</label>
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.namaKelas}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Mata Pelajaran
            </label>
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.namaMapel} ({s.kodeMapel})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              KKTP (0–100)
            </label>
            <input
              type="number"
              min="0"
              max="100"
              value={kktp}
              onChange={(e) => setKktp(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Guru Pengampu
            </label>
            <select
              value={teacherId}
              onChange={(e) => setTeacherId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nama} ({t.role})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="flex-1 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 h-[38px]"
            >
              {editingId ? <Save size={15} /> : <Plus size={15} />}
              <span>{editingId ? 'Update Mapping' : 'Simpan Mapping'}</span>
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                title="Batal Edit"
                className="px-3 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-600 h-[38px]"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Tabel Read, Filter, Update & Delete Mapping */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-slate-600">
            Total Mapping Terdaftar ({selectedTahun}): <strong>{yearMappings.length}</strong>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <select
              value={filterClassId}
              onChange={(e) => setFilterClassId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
            >
              <option value="ALL">Semua Kelas</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.namaKelas}
                </option>
              ))}
            </select>

            <div className="relative flex-1 sm:w-60">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari mapel / guru / kelas..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
                <th className="py-3 px-3">No</th>
                <th className="py-3 px-3">Kelas</th>
                <th className="py-3 px-3">Mata Pelajaran</th>
                <th className="py-3 px-3">KKTP</th>
                <th className="py-3 px-3">Guru Pengampu</th>
                <th className="py-3 px-3 text-right">Aksi (Edit / Hapus)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {yearMappings.map((m, idx) => {
                const cls = classes.find((c) => c.id === m.classId);
                const sub = subjects.find((s) => s.id === m.subjectId);
                const tch = accounts.find((a) => a.id === m.teacherId);
                const isBeingEdited = editingId === m.id;
                return (
                  <tr
                    key={m.id}
                    className={isBeingEdited ? 'bg-indigo-50/70' : 'hover:bg-slate-50'}
                  >
                    <td className="py-2.5 px-3 text-slate-500">{idx + 1}</td>
                    <td className="py-2.5 px-3 font-semibold">{cls?.namaKelas || '-'}</td>
                    <td className="py-2.5 px-3 font-medium text-indigo-700">
                      {sub?.namaMapel || '-'}
                      {sub?.kodeMapel ? (
                        <span className="ml-1.5 text-xs text-slate-400">({sub.kodeMapel})</span>
                      ) : null}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-800 font-bold text-xs">
                        {m.kktp}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{tch?.nama || '-'}</div>
                      {tch?.role && (
                        <div className="text-[11px] text-slate-500">{tch.role}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right space-x-1">
                      <button
                        type="button"
                        onClick={() => handleEditMapping(m)}
                        title="Edit Mapping"
                        className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 inline-flex items-center gap-1 text-xs font-semibold"
                      >
                        <Edit3 size={15} />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteMapping(
                            m,
                            cls?.namaKelas || '-',
                            sub?.namaMapel || '-'
                          )
                        }
                        title="Hapus Mapping"
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1 text-xs font-semibold"
                      >
                        <Trash2 size={15} />
                        <span>Hapus</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
              {yearMappings.length === 0 && (
                <tr>
                  <td colSpan="6" className="py-8 text-center text-xs text-slate-400">
                    Belum ada data mapping mata pelajaran untuk filter / tahun pelajaran{' '}
                    {selectedTahun}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// MODUL 8: GURU KELAS / GURU MAPEL - OLAH NILAI (PH 1-10, PTS, PSAS + BOBOT)
// ============================================================================
function TeacherGradeEntryModule({
  currentUser,
  selectedTahun,
  schoolData,
  classes,
  subjects,
  students,
  studentMappings,
  subjectMappings,
  grades,
  onBatchUpsertGrades,
  onSaveWeights,
  showToast
}) {
  // Mode sesuai flowchart: "berdasarkan mata pelajaran" atau "berdasarkan nama anak"
  const [entryMode, setEntryMode] = useState('by_subject');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [draftGrades, setDraftGrades] = useState({});
  const [isSaving, setIsSaving] = useState(false);

  // Pengaturan Bobot Nilai
  const [weightEditOpen, setWeightEditOpen] = useState(false);
  const [weightDraft, setWeightDraft] = useState({
    bobotPh: schoolData?.bobotPh ?? 50,
    bobotPts: schoolData?.bobotPts ?? 25,
    bobotPsas: schoolData?.bobotPsas ?? 25
  });

  useEffect(() => {
    setWeightDraft({
      bobotPh: schoolData?.bobotPh ?? 50,
      bobotPts: schoolData?.bobotPts ?? 25,
      bobotPsas: schoolData?.bobotPsas ?? 25
    });
  }, [schoolData]);

  // Filter mapping mata pelajaran yang diajar oleh guru yang login pada tahun aktif
  const myMappings = useMemo(() => {
    const yearMaps = subjectMappings.filter((m) => m.tahunPelajaran === selectedTahun);
    const own = yearMaps.filter((m) => m.teacherId === currentUser.id);
    return own.length > 0 ? own : yearMaps;
  }, [subjectMappings, selectedTahun, currentUser]);

  const availableClasses = useMemo(() => {
    const classIds = new Set(myMappings.map((m) => m.classId));
    return classes.filter((c) => classIds.has(c.id));
  }, [myMappings, classes]);

  useEffect(() => {
    if (availableClasses.length > 0 && !availableClasses.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(availableClasses[0].id);
    }
  }, [availableClasses, selectedClassId]);

  const availableSubjectsForClass = useMemo(() => {
    const subIds = new Set(
      myMappings.filter((m) => m.classId === selectedClassId).map((m) => m.subjectId)
    );
    return subjects.filter((s) => subIds.has(s.id));
  }, [myMappings, selectedClassId, subjects]);

  useEffect(() => {
    if (
      availableSubjectsForClass.length > 0 &&
      !availableSubjectsForClass.some((s) => s.id === selectedSubjectId)
    ) {
      setSelectedSubjectId(availableSubjectsForClass[0].id);
    }
  }, [availableSubjectsForClass, selectedSubjectId]);

  const studentsInClass = useMemo(() => {
    const ids = new Set(
      studentMappings
        .filter((m) => m.tahunPelajaran === selectedTahun && m.classId === selectedClassId)
        .map((m) => m.studentId)
    );
    return sortStudentsAZ(students.filter((s) => ids.has(s.id)));
  }, [studentMappings, selectedTahun, selectedClassId, students]);

  useEffect(() => {
    if (studentsInClass.length > 0 && !studentsInClass.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(studentsInClass[0].id);
    }
  }, [studentsInClass, selectedStudentId]);

  // Sinkronisasi draftGrades dari database saat filter berubah
  useEffect(() => {
    const nextDraft = {};
    if (entryMode === 'by_subject') {
      studentsInClass.forEach((std) => {
        const found = grades.find(
          (g) =>
            g.tahunPelajaran === selectedTahun &&
            g.classId === selectedClassId &&
            g.subjectId === selectedSubjectId &&
            g.studentId === std.id
        );
        nextDraft[std.id] = found ? { ...found } : {};
      });
    } else {
      availableSubjectsForClass.forEach((sub) => {
        const found = grades.find(
          (g) =>
            g.tahunPelajaran === selectedTahun &&
            g.classId === selectedClassId &&
            g.subjectId === sub.id &&
            g.studentId === selectedStudentId
        );
        nextDraft[sub.id] = found ? { ...found } : {};
      });
    }
    setDraftGrades(nextDraft);
  }, [
    entryMode,
    selectedTahun,
    selectedClassId,
    selectedSubjectId,
    selectedStudentId,
    studentsInClass,
    availableSubjectsForClass,
    grades
  ]);

  const activeMapping = myMappings.find(
    (m) => m.classId === selectedClassId && m.subjectId === selectedSubjectId
  );
  const activeKktp = activeMapping?.kktp ?? 75;

  const handleCellChange = (rowKey, field, rawValue) => {
    let val = rawValue;
    if (rawValue !== '') {
      const num = Number(rawValue);
      if (num < 0) val = 0;
      if (num > 100) val = 100;
    }
    setDraftGrades((prev) => ({
      ...prev,
      [rowKey]: {
        ...(prev[rowKey] || {}),
        [field]: val
      }
    }));
  };

  const handleSaveAllGrades = async () => {
    setIsSaving(true);
    try {
      const batchList = [];
      if (entryMode === 'by_subject') {
        studentsInClass.forEach((std) => {
          const entry = draftGrades[std.id] || {};
          batchList.push({
            ...entry,
            id: sanitizeDocId(`grd_${selectedTahun}_${selectedClassId}_${selectedSubjectId}_${std.id}`),
            tahunPelajaran: selectedTahun,
            classId: selectedClassId,
            subjectId: selectedSubjectId,
            studentId: std.id
          });
        });
      } else {
        availableSubjectsForClass.forEach((sub) => {
          const entry = draftGrades[sub.id] || {};
          batchList.push({
            ...entry,
            id: sanitizeDocId(`grd_${selectedTahun}_${selectedClassId}_${sub.id}_${selectedStudentId}`),
            tahunPelajaran: selectedTahun,
            classId: selectedClassId,
            subjectId: sub.id,
            studentId: selectedStudentId
          });
        });
      }
      await onBatchUpsertGrades(batchList);
      showToast('Seluruh nilai PH, PTS & PSAS berhasil disimpan ke database!');
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan nilai.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleImportGradesCsv = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const rows = parseCsvText(String(evt.target?.result || ''));
      if (rows.length === 0) {
        showToast('File CSV nilai kosong atau tidak valid.', 'error');
        return;
      }
      let matchedCount = 0;
      const updated = { ...draftGrades };

      rows.forEach((r) => {
        const std = studentsInClass.find(
          (s) => s.nis === r.nis || s.nama.toLowerCase() === (r.nama || '').toLowerCase()
        );
        if (std) {
          matchedCount++;
          const patch = { ...(updated[std.id] || {}) };
          for (let i = 1; i <= 10; i++) {
            const key = `ph${i}`;
            if (r[key] !== undefined && r[key] !== '') patch[key] = Number(r[key]);
          }
          if (r.pts !== undefined && r.pts !== '') patch.pts = Number(r.pts);
          if (r.psas !== undefined && r.psas !== '') patch.psas = Number(r.psas);
          updated[std.id] = patch;
        }
      });

      setDraftGrades(updated);
      showToast(
        `${matchedCount} baris nilai dimuat dari CSV. Klik "Simpan Semua Nilai" untuk menyimpan.`
      );
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const currentWeights = {
    bobotPh: schoolData?.bobotPh ?? 50,
    bobotPts: schoolData?.bobotPts ?? 25,
    bobotPsas: schoolData?.bobotPsas ?? 25
  };

  return (
    <div className="space-y-6">
      {/* Header & Filter Olah Nilai */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Olah Nilai Siswa (PH 1–10, PTS, PSAS)
            </h2>
            <p className="text-xs text-slate-500">
              Tahun Pelajaran: <strong>{selectedTahun}</strong> • Bobot Aktif: Rata PH{' '}
              <strong>{currentWeights.bobotPh}%</strong>, PTS{' '}
              <strong>{currentWeights.bobotPts}%</strong>, PSAS{' '}
              <strong>{currentWeights.bobotPsas}%</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setWeightEditOpen((v) => !v)}
              className="px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold flex items-center gap-1.5"
            >
              <Sliders size={14} />
              <span>Ubah Bobot Nilai</span>
            </button>

            {entryMode === 'by_subject' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsvTemplate(
                      'template_nilai_siolani.csv',
                      [
                        'nis',
                        'nama',
                        'ph1',
                        'ph2',
                        'ph3',
                        'ph4',
                        'ph5',
                        'ph6',
                        'ph7',
                        'ph8',
                        'ph9',
                        'ph10',
                        'pts',
                        'psas'
                      ],
                      studentsInClass.map((s) => [
                        s.nis,
                        s.nama,
                        '85',
                        '88',
                        '',
                        '',
                        '',
                        '',
                        '',
                        '',
                        '',
                        '',
                        '86',
                        '87'
                      ])
                    )
                  }
                  className="px-3 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Download size={14} />
                  <span>Template CSV</span>
                </button>
                <label className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                  <Upload size={14} />
                  <span>Import CSV</span>
                  <input
                    type="file"
                    accept=".csv"
                    onChange={handleImportGradesCsv}
                    className="hidden"
                  />
                </label>
              </>
            )}

            <button
              type="button"
              disabled={isSaving}
              onClick={handleSaveAllGrades}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm"
            >
              <Save size={15} />
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Semua Nilai'}</span>
            </button>
          </div>
        </div>

        {/* Panel Pengaturan Bobot Inline */}
        {weightEditOpen && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-end gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bobot Rata PH (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={weightDraft.bobotPh}
                onChange={(e) =>
                  setWeightDraft((p) => ({ ...p, bobotPh: Number(e.target.value) }))
                }
                className="w-28 px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-bold bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bobot PTS (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={weightDraft.bobotPts}
                onChange={(e) =>
                  setWeightDraft((p) => ({ ...p, bobotPts: Number(e.target.value) }))
                }
                className="w-28 px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-bold bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bobot PSAS (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={weightDraft.bobotPsas}
                onChange={(e) =>
                  setWeightDraft((p) => ({ ...p, bobotPsas: Number(e.target.value) }))
                }
                className="w-28 px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-bold bg-white"
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                if (onSaveWeights) {
                  await onSaveWeights(weightDraft);
                  setWeightEditOpen(false);
                }
              }}
              className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
            >
              Simpan Bobot ({weightDraft.bobotPh + weightDraft.bobotPts + weightDraft.bobotPsas}%)
            </button>
          </div>
        )}

        {/* Pilihan Mode Olah Nilai & Filter Kelas / Mapel / Anak */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Mode Pengolahan Nilai
            </label>
            <select
              value={entryMode}
              onChange={(e) => setEntryMode(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold bg-white"
            >
              <option value="by_subject">Berdasarkan Mata Pelajaran</option>
              <option value="by_student">Berdasarkan Nama Anak</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Pilih Kelas</label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold bg-white"
            >
              {availableClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.namaKelas}
                </option>
              ))}
            </select>
          </div>

          {entryMode === 'by_subject' ? (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Pilih Mata Pelajaran (KKTP: {activeKktp})
              </label>
              <select
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold bg-white"
              >
                {availableSubjectsForClass.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.namaMapel}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Pilih Nama Anak
              </label>
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold bg-white"
              >
                {studentsInClass.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nama} ({s.nis})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Tabel Input Nilai Interaktif */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-900 text-white">
                <th className="py-3 px-2.5 sticky left-0 bg-slate-900 z-10">No</th>
                <th className="py-3 px-3 sticky left-8 bg-slate-900 z-10 min-w-[180px]">
                  {entryMode === 'by_subject' ? 'Nama Murid' : 'Mata Pelajaran'}
                </th>
                <th className="py-3 px-2 text-center">KKTP</th>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                  <th key={num} className="py-3 px-1.5 text-center min-w-[54px]">
                    PH{num}
                  </th>
                ))}
                <th className="py-3 px-2 text-center bg-indigo-900">
                  Rata PH
                  <div className="text-[10px] font-normal text-indigo-200">
                    ({currentWeights.bobotPh}%)
                  </div>
                </th>
                <th className="py-3 px-2 text-center min-w-[60px]">
                  PTS
                  <div className="text-[10px] font-normal text-slate-300">
                    ({currentWeights.bobotPts}%)
                  </div>
                </th>
                <th className="py-3 px-2 text-center min-w-[60px]">
                  PSAS
                  <div className="text-[10px] font-normal text-slate-300">
                    ({currentWeights.bobotPsas}%)
                  </div>
                </th>
                <th className="py-3 px-2.5 text-center bg-emerald-900">Nilai Akhir</th>
                <th className="py-3 px-2.5 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {entryMode === 'by_subject'
                ? studentsInClass.map((std, idx) => {
                    const rowData = draftGrades[std.id] || {};
                    const metrics = calculateGradeMetrics(rowData, currentWeights);
                    const isTuntas =
                      metrics.nilaiAkhir !== null && metrics.nilaiAkhir >= Number(activeKktp);

                    return (
                      <tr key={std.id} className="hover:bg-slate-50">
                        <td className="py-2 px-2.5 sticky left-0 bg-white font-medium text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 sticky left-8 bg-white font-semibold text-slate-900">
                          <div>{std.nama}</div>
                          <div className="text-[10px] text-slate-400">NIS: {std.nis}</div>
                        </td>
                        <td className="py-2 px-2 text-center font-bold text-slate-600">
                          {activeKktp}
                        </td>
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                          <td key={num} className="py-1.5 px-1 text-center">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              value={rowData[`ph${num}`] ?? ''}
                              onChange={(e) => handleCellChange(std.id, `ph${num}`, e.target.value)}
                              className="w-12 px-1 py-1 text-center rounded border border-slate-200 focus:border-indigo-500 focus:outline-none"
                            />
                          </td>
                        ))}
                        <td className="py-2 px-2 text-center font-bold bg-indigo-50/70 text-indigo-800">
                          {formatOneDecimal(metrics.rataPh)}
                        </td>
                        <td className="py-1.5 px-1 text-center">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={rowData.pts ?? ''}
                            onChange={(e) => handleCellChange(std.id, 'pts', e.target.value)}
                            className="w-14 px-1 py-1 text-center rounded border border-slate-300 font-semibold focus:border-indigo-500 focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-1 text-center">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={rowData.psas ?? ''}
                            onChange={(e) => handleCellChange(std.id, 'psas', e.target.value)}
                            className="w-14 px-1 py-1 text-center rounded border border-slate-300 font-semibold focus:border-indigo-500 focus:outline-none"
                          />
                        </td>
                        <td className="py-2 px-2.5 text-center font-extrabold text-sm bg-emerald-50/70 text-slate-900">
                          {metrics.nilaiAkhir ?? '-'}
                        </td>
                        <td className="py-2 px-2.5 text-center">
                          {metrics.nilaiAkhir === null ? (
                            <span className="text-slate-400">-</span>
                          ) : isTuntas ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                              Tuntas
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-[10px]">
                              Belum
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                : availableSubjectsForClass.map((sub, idx) => {
                    const rowData = draftGrades[sub.id] || {};
                    const mapObj = myMappings.find(
                      (m) => m.classId === selectedClassId && m.subjectId === sub.id
                    );
                    const subKktp = mapObj?.kktp ?? 75;
                    const metrics = calculateGradeMetrics(rowData, currentWeights);
                    const isTuntas =
                      metrics.nilaiAkhir !== null && metrics.nilaiAkhir >= Number(subKktp);

                    return (
                      <tr key={sub.id} className="hover:bg-slate-50">
                        <td className="py-2 px-2.5 sticky left-0 bg-white font-medium text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 sticky left-8 bg-white font-semibold text-slate-900">
                          <div>{sub.namaMapel}</div>
                          <div className="text-[10px] text-slate-400">Kode: {sub.kodeMapel}</div>
                        </td>
                        <td className="py-2 px-2 text-center font-bold text-slate-600">{subKktp}</td>
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                          <td key={num} className="py-1.5 px-1 text-center">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              value={rowData[`ph${num}`] ?? ''}
                              onChange={(e) => handleCellChange(sub.id, `ph${num}`, e.target.value)}
                              className="w-12 px-1 py-1 text-center rounded border border-slate-200 focus:border-indigo-500 focus:outline-none"
                            />
                          </td>
                        ))}
                        <td className="py-2 px-2 text-center font-bold bg-indigo-50/70 text-indigo-800">
                          {formatOneDecimal(metrics.rataPh)}
                        </td>
                        <td className="py-1.5 px-1 text-center">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={rowData.pts ?? ''}
                            onChange={(e) => handleCellChange(sub.id, 'pts', e.target.value)}
                            className="w-14 px-1 py-1 text-center rounded border border-slate-300 font-semibold focus:border-indigo-500 focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-1 text-center">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={rowData.psas ?? ''}
                            onChange={(e) => handleCellChange(sub.id, 'psas', e.target.value)}
                            className="w-14 px-1 py-1 text-center rounded border border-slate-300 font-semibold focus:border-indigo-500 focus:outline-none"
                          />
                        </td>
                        <td className="py-2 px-2.5 text-center font-extrabold text-sm bg-emerald-50/70 text-slate-900">
                          {metrics.nilaiAkhir ?? '-'}
                        </td>
                        <td className="py-2 px-2.5 text-center">
                          {metrics.nilaiAkhir === null ? (
                            <span className="text-slate-400">-</span>
                          ) : isTuntas ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                              Tuntas
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-[10px]">
                              Belum
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// MODUL 9: REKAP & ANALISIS NILAI AKHIR (GURU & KEPALA SEKOLAH) + CETAK + EXCEL
// ============================================================================
function RecapAndAnalysisModule({
  mode,
  currentUser,
  selectedTahun,
  schoolData,
  classes,
  subjects,
  students,
  accounts,
  studentMappings,
  subjectMappings,
  grades,
  showToast
}) {
  // Mode rekap: 'leger' (Semua Anak & Semua Mapel), 'by_subject' (Mata Pelajaran), atau 'by_student' (Nama Murid)
  const [recapMode, setRecapMode] = useState('leger');
  const [filterClassId, setFilterClassId] = useState('ALL');
  const [filterSubjectId, setFilterSubjectId] = useState('ALL');
  const [filterStudentId, setFilterStudentId] = useState('ALL');
  const [legerSortBy, setLegerSortBy] = useState('name_az');

  const currentWeights = {
    bobotPh: schoolData?.bobotPh ?? 50,
    bobotPts: schoolData?.bobotPts ?? 25,
    bobotPsas: schoolData?.bobotPsas ?? 25
  };

  // Semua mapping tahun pelajaran aktif (untuk leger lintas semua mapel di kelas)
  const allYearMappings = useMemo(
    () => subjectMappings.filter((m) => m.tahunPelajaran === selectedTahun),
    [subjectMappings, selectedTahun]
  );

  // Mapping yang relevan sesuai role (Guru hanya mapel/kelasnya untuk filter per-mapel, KS melihat semua)
  const scopedMappings = useMemo(() => {
    if (mode === 'teacher') {
      const own = allYearMappings.filter((m) => m.teacherId === currentUser.id);
      return own.length > 0 ? own : allYearMappings;
    }
    return allYearMappings;
  }, [allYearMappings, mode, currentUser]);

  const availableClasses = useMemo(() => {
    const ids = new Set(scopedMappings.map((m) => m.classId));
    const matched = classes.filter((c) => ids.has(c.id));
    return matched.length > 0 ? matched : classes;
  }, [scopedMappings, classes]);

  // Saat mode Leger aktif, otomatis pilih kelas pertama agar tabel leger per rombel langsung rapi
  useEffect(() => {
    if (recapMode === 'leger' && filterClassId === 'ALL' && availableClasses.length > 0) {
      setFilterClassId(availableClasses[0].id);
    }
  }, [recapMode, filterClassId, availableClasses]);

  const availableSubjects = useMemo(() => {
    const filteredMaps =
      filterClassId === 'ALL'
        ? scopedMappings
        : scopedMappings.filter((m) => m.classId === filterClassId);
    const ids = new Set(filteredMaps.map((m) => m.subjectId));
    return subjects.filter((s) => ids.has(s.id));
  }, [scopedMappings, filterClassId, subjects]);

  const availableStudents = useMemo(() => {
    const allowedClassIds =
      filterClassId === 'ALL'
        ? new Set(availableClasses.map((c) => c.id))
        : new Set([filterClassId]);

    const stdIds = new Set(
      studentMappings
        .filter((sm) => sm.tahunPelajaran === selectedTahun && allowedClassIds.has(sm.classId))
        .map((sm) => sm.studentId)
    );
    return sortStudentsAZ(students.filter((s) => stdIds.has(s.id)));
  }, [studentMappings, selectedTahun, filterClassId, availableClasses, students]);

  // Pastikan pilihan murid tetap valid saat filter kelas atau mode berubah
  useEffect(() => {
    if (recapMode === 'by_student') {
      if (
        filterStudentId !== 'ALL' &&
        !availableStudents.some((s) => s.id === filterStudentId)
      ) {
        setFilterStudentId(availableStudents.length > 0 ? availableStudents[0].id : 'ALL');
      }
    }
  }, [recapMode, availableStudents, filterStudentId]);

  const handleRecapModeChange = (nextMode) => {
    setRecapMode(nextMode);
    if (nextMode === 'leger') {
      setFilterSubjectId('ALL');
      setFilterStudentId('ALL');
      if (filterClassId === 'ALL' && availableClasses.length > 0) {
        setFilterClassId(availableClasses[0].id);
      }
    } else if (nextMode === 'by_student') {
      setFilterSubjectId('ALL');
      if (filterStudentId === 'ALL' && availableStudents.length > 0) {
        setFilterStudentId(availableStudents[0].id);
      }
    } else {
      setFilterStudentId('ALL');
    }
  };

  // ==========================================================================
  // KALKULASI DATA LEGER (SEMUA ANAK & SEMUA MAPEL TERDAFTAR)
  // ==========================================================================
  const legerData = useMemo(() => {
    // Daftar seluruh mata pelajaran yang terdaftar beserta KKTP untuk kelas terpilih
    const legerSubjects = subjects.map((sub) => {
      const mapObj =
        filterClassId !== 'ALL'
          ? allYearMappings.find((m) => m.classId === filterClassId && m.subjectId === sub.id)
          : allYearMappings.find((m) => m.subjectId === sub.id);
      return {
        ...sub,
        kktp: Number(mapObj?.kktp ?? 75)
      };
    });

    // Daftar murid pada kelas terpilih (atau seluruh kelas yang diampu jika ALL)
    const targetClassIds =
      filterClassId === 'ALL'
        ? new Set(availableClasses.map((c) => c.id))
        : new Set([filterClassId]);

    const mappedEntries = studentMappings.filter(
      (sm) => sm.tahunPelajaran === selectedTahun && targetClassIds.has(sm.classId)
    );

    const uniqueStudentsMap = new Map();
    mappedEntries.forEach((sm) => {
      const std = students.find((s) => s.id === sm.studentId);
      if (std && !uniqueStudentsMap.has(std.id)) {
        uniqueStudentsMap.set(std.id, { student: std, classId: sm.classId });
      }
    });

    const sortedStudentEntries = Array.from(uniqueStudentsMap.values()).sort((a, b) =>
      (a.student?.nama || '').localeCompare(b.student?.nama || '', 'id', {
        sensitivity: 'base'
      })
    );

    const rawRows = sortedStudentEntries.map(({ student: std, classId }) => {
      const cls = classes.find((c) => c.id === classId);
      const scoresBySubject = {};
      let sumScore = 0;
      let countScored = 0;
      let tuntasSubCount = 0;
      let belumSubCount = 0;

      legerSubjects.forEach((sub) => {
        const mapForClass = allYearMappings.find(
          (m) => m.classId === classId && m.subjectId === sub.id
        );
        const kktpVal = Number(mapForClass?.kktp ?? sub.kktp ?? 75);

        const grd = grades.find(
          (g) =>
            g.tahunPelajaran === selectedTahun &&
            g.classId === classId &&
            g.subjectId === sub.id &&
            g.studentId === std.id
        );

        const metrics = grd ? calculateGradeMetrics(grd, currentWeights) : { nilaiAkhir: null };
        const val = metrics.nilaiAkhir;
        scoresBySubject[sub.id] = val;

        if (val !== null) {
          sumScore += val;
          countScored += 1;
          if (val >= kktpVal) {
            tuntasSubCount += 1;
          } else {
            belumSubCount += 1;
          }
        }
      });

      const jumlahNilai = countScored > 0 ? Math.round(sumScore) : null;
      const rataRata = countScored > 0 ? Number((sumScore / countScored).toFixed(1)) : null;

      let keterangan = 'Belum Dinilai';
      if (countScored > 0) {
        keterangan =
          belumSubCount === 0
            ? 'Tuntas Semua Mapel'
            : `Belum Tuntas (${belumSubCount} Mapel)`;
      }

      return {
        studentId: std.id,
        nis: std.nis || '-',
        nisn: std.nisn || '-',
        namaSiswa: std.nama,
        lp: std.lp || '-',
        namaKelas: cls?.namaKelas || '-',
        scoresBySubject,
        jumlahNilai,
        rataRata,
        peringkat: null,
        keterangan,
        isAllTuntas: countScored > 0 && belumSubCount === 0,
        hasAnyScore: countScored > 0
      };
    });

    // Hitung Peringkat berdasarkan Rata-Rata Nilai (dan Jumlah Nilai jika seri)
    const rankedPool = rawRows
      .filter((r) => r.rataRata !== null)
      .sort((a, b) => {
        if (b.rataRata !== a.rataRata) return b.rataRata - a.rataRata;
        return (b.jumlahNilai || 0) - (a.jumlahNilai || 0);
      });

    const rankMap = new Map();
    rankedPool.forEach((item, idx) => {
      if (idx > 0) {
        const prev = rankedPool[idx - 1];
        if (prev.rataRata === item.rataRata && prev.jumlahNilai === item.jumlahNilai) {
          rankMap.set(item.studentId, rankMap.get(prev.studentId));
          return;
        }
      }
      rankMap.set(item.studentId, idx + 1);
    });

    const rowsWithRank = rawRows.map((r) => ({
      ...r,
      peringkat: rankMap.get(r.studentId) ?? null
    }));

    const finalRows =
      legerSortBy === 'rank'
        ? [...rowsWithRank].sort((a, b) => {
            if (a.peringkat === null && b.peringkat === null) return 0;
            if (a.peringkat === null) return 1;
            if (b.peringkat === null) return -1;
            return a.peringkat - b.peringkat;
          })
        : rowsWithRank;

    // Hitung 4 Baris Ringkasan Bawah: Rata-Rata, Nilai Tertinggi, Nilai Terendah, Ketuntasan
    const avgBySubject = {};
    const maxBySubject = {};
    const minBySubject = {};
    const ketuntasanBySubject = {};

    legerSubjects.forEach((sub) => {
      const validScores = rowsWithRank
        .map((r) => r.scoresBySubject[sub.id])
        .filter((v) => v !== null && v !== undefined);

      if (validScores.length > 0) {
        const sum = validScores.reduce((acc, v) => acc + v, 0);
        avgBySubject[sub.id] = Number((sum / validScores.length).toFixed(1));
        maxBySubject[sub.id] = Math.round(Math.max(...validScores));
        minBySubject[sub.id] = Math.round(Math.min(...validScores));
        const tuntasCount = validScores.filter((v) => v >= sub.kktp).length;
        const pct = Math.round((tuntasCount / validScores.length) * 100);
        ketuntasanBySubject[sub.id] = `${tuntasCount}/${validScores.length} (${pct}%)`;
      } else {
        avgBySubject[sub.id] = '-';
        maxBySubject[sub.id] = '-';
        minBySubject[sub.id] = '-';
        ketuntasanBySubject[sub.id] = '-';
      }
    });

    const validOveralls = rowsWithRank
      .map((r) => r.rataRata)
      .filter((v) => v !== null && v !== undefined);
    const validJumlahs = rowsWithRank
      .map((r) => r.jumlahNilai)
      .filter((v) => v !== null && v !== undefined);

    const avgOverall =
      validOveralls.length > 0
        ? Number((validOveralls.reduce((a, b) => a + b, 0) / validOveralls.length).toFixed(1))
        : '-';
    const maxOverall = validOveralls.length > 0 ? Math.max(...validOveralls) : '-';
    const minOverall = validOveralls.length > 0 ? Math.min(...validOveralls) : '-';

    const avgJumlah =
      validJumlahs.length > 0
        ? Number((validJumlahs.reduce((a, b) => a + b, 0) / validJumlahs.length).toFixed(1))
        : '-';
    const maxJumlah = validJumlahs.length > 0 ? Math.round(Math.max(...validJumlahs)) : '-';
    const minJumlah = validJumlahs.length > 0 ? Math.round(Math.min(...validJumlahs)) : '-';

    const scoredStudentsCount = rowsWithRank.filter((r) => r.hasAnyScore).length;
    const allTuntasStudentsCount = rowsWithRank.filter((r) => r.isAllTuntas).length;
    const ketuntasanOverall =
      scoredStudentsCount > 0
        ? `${allTuntasStudentsCount}/${scoredStudentsCount} (${Math.round(
            (allTuntasStudentsCount / scoredStudentsCount) * 100
          )}%)`
        : '-';

    return {
      legerSubjects,
      rows: finalRows,
      footerStats: {
        avgBySubject,
        maxBySubject,
        minBySubject,
        ketuntasanBySubject,
        avgOverall,
        maxOverall,
        minOverall,
        avgJumlah,
        maxJumlah,
        minJumlah,
        ketuntasanOverall,
        scoredStudentsCount,
        allTuntasStudentsCount,
        overallTuntasPct:
          scoredStudentsCount > 0
            ? Math.round((allTuntasStudentsCount / scoredStudentsCount) * 100)
            : 0
      }
    };
  }, [
    subjects,
    filterClassId,
    allYearMappings,
    availableClasses,
    studentMappings,
    selectedTahun,
    students,
    classes,
    grades,
    currentWeights,
    legerSortBy
  ]);

  // Susun baris rekap rincian (untuk mode by_subject / by_student)
  const reportRows = useMemo(() => {
    const activeMaps = scopedMappings.filter((m) => {
      if (filterClassId !== 'ALL' && m.classId !== filterClassId) return false;
      if (recapMode === 'by_subject' && filterSubjectId !== 'ALL' && m.subjectId !== filterSubjectId) {
        return false;
      }
      return true;
    });

    const rows = [];
    activeMaps.forEach((m) => {
      const cls = classes.find((c) => c.id === m.classId);
      const sub = subjects.find((s) => s.id === m.subjectId);
      const tch = accounts.find((a) => a.id === m.teacherId);

      const classStudents = sortStudentsAZ(
        studentMappings
          .filter((sm) => sm.tahunPelajaran === selectedTahun && sm.classId === m.classId)
          .map((sm) => students.find((s) => s.id === sm.studentId))
          .filter(Boolean)
      );

      classStudents.forEach((std) => {
        if (recapMode === 'by_student' && filterStudentId !== 'ALL' && std.id !== filterStudentId) {
          return;
        }

        const grd =
          grades.find(
            (g) =>
              g.tahunPelajaran === selectedTahun &&
              g.classId === m.classId &&
              g.subjectId === m.subjectId &&
              g.studentId === std.id
          ) || {};

        const metrics = calculateGradeMetrics(grd, currentWeights);
        const kktpVal = Number(m.kktp ?? 75);
        const status =
          metrics.nilaiAkhir === null
            ? 'Belum Dinilai'
            : metrics.nilaiAkhir >= kktpVal
            ? 'Tuntas'
            : 'Belum Tuntas';

        rows.push({
          key: `${m.id}_${std.id}`,
          nis: std.nis,
          nisn: std.nisn || '-',
          namaSiswa: std.nama,
          lp: std.lp,
          namaKelas: cls?.namaKelas || '-',
          namaMapel: sub?.namaMapel || '-',
          namaGuru: tch?.nama || '-',
          nipGuru: tch?.nip || '-',
          kktp: kktpVal,
          ph1: grd.ph1,
          ph2: grd.ph2,
          ph3: grd.ph3,
          ph4: grd.ph4,
          ph5: grd.ph5,
          ph6: grd.ph6,
          ph7: grd.ph7,
          ph8: grd.ph8,
          ph9: grd.ph9,
          ph10: grd.ph10,
          rataPh: metrics.rataPh,
          pts: metrics.ptsVal,
          psas: metrics.psasVal,
          nilaiAkhir: metrics.nilaiAkhir,
          status
        });
      });
    });

    return rows;
  }, [
    scopedMappings,
    recapMode,
    filterClassId,
    filterSubjectId,
    filterStudentId,
    classes,
    subjects,
    accounts,
    studentMappings,
    selectedTahun,
    students,
    grades,
    currentWeights
  ]);

  // Statistik Analisis (menyesuaikan mode Leger maupun mode Rincian)
  const analytics = useMemo(() => {
    if (recapMode === 'leger') {
      const f = legerData.footerStats;
      return {
        total: f.scoredStudentsCount,
        avg: f.avgOverall === '-' ? 0 : f.avgOverall,
        max: f.maxOverall === '-' ? 0 : f.maxOverall,
        min: f.minOverall === '-' ? 0 : f.minOverall,
        tuntasCount: f.allTuntasStudentsCount,
        belumCount: Math.max(0, f.scoredStudentsCount - f.allTuntasStudentsCount),
        tuntasPct: f.overallTuntasPct
      };
    }

    const scored = reportRows.filter((r) => r.nilaiAkhir !== null);
    const total = scored.length;
    const sum = scored.reduce((acc, r) => acc + r.nilaiAkhir, 0);
    const avg = total > 0 ? Number((sum / total).toFixed(1)) : 0;
    const max = total > 0 ? Math.max(...scored.map((r) => r.nilaiAkhir)) : 0;
    const min = total > 0 ? Math.min(...scored.map((r) => r.nilaiAkhir)) : 0;
    const tuntasCount = scored.filter((r) => r.status === 'Tuntas').length;
    const belumCount = scored.filter((r) => r.status === 'Belum Tuntas').length;
    const tuntasPct = total > 0 ? Math.round((tuntasCount / total) * 100) : 0;

    return { total, avg, max, min, tuntasCount, belumCount, tuntasPct };
  }, [recapMode, legerData, reportRows]);

  const selectedClassName =
    filterClassId === 'ALL'
      ? 'Semua Kelas'
      : classes.find((c) => c.id === filterClassId)?.namaKelas || '';
  const selectedSubjectName =
    filterSubjectId === 'ALL'
      ? 'Semua Mata Pelajaran'
      : subjects.find((s) => s.id === filterSubjectId)?.namaMapel || '';
  const selectedStudentObj =
    filterStudentId === 'ALL' ? null : students.find((s) => s.id === filterStudentId) || null;
  const selectedStudentName = selectedStudentObj
    ? `${selectedStudentObj.nama} (NIS: ${selectedStudentObj.nis})`
    : 'Semua Murid';

  const handlePrint = () => {
    window.print();
  };

  const handleExportExcel = () => {
    if (recapMode === 'leger') {
      if (legerData.rows.length === 0) {
        showToast('Tidak ada data murid pada kelas terpilih untuk diekspor.', 'error');
        return;
      }
      exportLegerToExcel({
        title: `LEGER NILAI SEMUA MAPEL - ${selectedClassName.toUpperCase()}`,
        subtitle: `Tahun Pelajaran: ${selectedTahun} | Kelas: ${selectedClassName}`,
        schoolData,
        legerSubjects: legerData.legerSubjects,
        legerRows: legerData.rows,
        footerStats: legerData.footerStats,
        weights: currentWeights
      });
      showToast('File Excel Leger Nilai berhasil diunduh!');
      return;
    }

    if (reportRows.length === 0) {
      showToast('Tidak ada data untuk diekspor.', 'error');
      return;
    }
    const excelSubjectOrStudent =
      recapMode === 'by_student'
        ? `MURID_${selectedStudentObj ? selectedStudentObj.nama.toUpperCase() : 'SEMUA_MURID'}`
        : selectedSubjectName.toUpperCase();

    exportReportToExcel({
      title: `REKAP NILAI AKHIR - ${excelSubjectOrStudent} (${selectedClassName.toUpperCase()})`,
      subtitle:
        recapMode === 'by_student'
          ? `Tahun Pelajaran: ${selectedTahun} | Murid: ${selectedStudentName}`
          : `Tahun Pelajaran: ${selectedTahun} | Mata Pelajaran: ${selectedSubjectName}`,
      schoolData,
      rows: reportRows,
      weights: currentWeights
    });
    showToast('File Excel nilai akhir berhasil diunduh!');
  };

  return (
    <div className="space-y-6">
      {/* Control Bar (Non-Print) */}
      <div className="no-print bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {mode === 'ks'
                ? 'Rekap, Leger & Analisis Semua Mata Pelajaran dan Kelas (Kepala Sekolah)'
                : 'Rekap, Leger & Analisis Nilai Akhir'}
            </h2>
            <p className="text-xs text-slate-500">
              Pilih mode Leger (Semua Anak & Semua Mapel), per Mata Pelajaran, atau per Nama
              Murid, cetak laporan resmi, atau ekspor ke Excel.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Printer size={15} />
              <span>{recapMode === 'leger' ? 'Cetak Leger Nilai' : 'Cetak Laporan Nilai'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <FileSpreadsheet size={15} />
              <span>
                {recapMode === 'leger' ? 'Ekspor Leger EXCEL' : 'Ekspor Nilai Akhir EXCEL'}
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Jenis Tampilan Rekap
            </label>
            <select
              value={recapMode}
              onChange={(e) => handleRecapModeChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold bg-white"
            >
              <option value="leger">Leger Nilai (Semua Anak & Semua Mapel)</option>
              <option value="by_subject">Berdasarkan Mata Pelajaran</option>
              <option value="by_student">Berdasarkan Nama Murid</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Filter Kelas
            </label>
            <select
              value={filterClassId}
              onChange={(e) => setFilterClassId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold bg-white"
            >
              <option value="ALL">Semua Kelas</option>
              {availableClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.namaKelas}
                </option>
              ))}
            </select>
          </div>

          {recapMode === 'leger' ? (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Urutan Baris Siswa
              </label>
              <select
                value={legerSortBy}
                onChange={(e) => setLegerSortBy(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold bg-white"
              >
                <option value="name_az">Urut Abjad Nama (A–Z)</option>
                <option value="rank">Urut Peringkat Tertinggi (1–N)</option>
              </select>
            </div>
          ) : recapMode === 'by_subject' ? (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Filter Mata Pelajaran
              </label>
              <select
                value={filterSubjectId}
                onChange={(e) => setFilterSubjectId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold bg-white"
              >
                <option value="ALL">Semua Mata Pelajaran</option>
                {availableSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.namaMapel}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Filter Nama Murid
              </label>
              <select
                value={filterStudentId}
                onChange={(e) => setFilterStudentId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold bg-white"
              >
                <option value="ALL">Semua Murid</option>
                {availableStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nama} ({s.nis})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Kartu Ringkasan Analisis */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500 font-medium">
            {recapMode === 'leger' ? 'Rata-Rata Nilai Kelas' : 'Rata-Rata Nilai Akhir'}
          </div>
          <div className="text-2xl font-extrabold text-indigo-600 mt-1">
            {formatOneDecimal(analytics.avg)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {recapMode === 'leger'
              ? `Dari ${analytics.total} murid bernilai`
              : `Dari ${analytics.total} entri nilai`}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500 font-medium">
            {recapMode === 'leger' ? 'Ketuntasan Semua Mapel' : 'Ketuntasan KKTP'}
          </div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1">
            {analytics.tuntasPct}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {analytics.tuntasCount} Tuntas • {analytics.belumCount} Belum
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500 font-medium">Nilai Tertinggi</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">
            {recapMode === 'leger' ? formatOneDecimal(analytics.max) : analytics.max}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Capaian maksimal</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500 font-medium">Nilai Terendah</div>
          <div className="text-2xl font-extrabold text-amber-600 mt-1">
            {recapMode === 'leger' ? formatOneDecimal(analytics.min) : analytics.min}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Perlu perhatian khusus</div>
        </div>
      </div>

      {/* Area Laporan Resmi (Bisa Dicetak Langsung) */}
      <div
        id="printable-report-area"
        className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-6"
      >
        {/* Kop Surat Sekolah */}
        <div className="flex items-center justify-between border-b-2 border-slate-900 pb-4 gap-4">
          {schoolData.urlLogoPemda ? (
            <img
              src={schoolData.urlLogoPemda}
              alt="Logo Pemda"
              className="w-16 h-16 object-contain"
            />
          ) : (
            <div className="w-14 h-14 rounded-xl bg-slate-100 border border-slate-300 flex items-center justify-center text-slate-400 text-[10px] text-center font-bold">
              LOGO PEMDA
            </div>
          )}

          <div className="text-center flex-1">
            <div className="text-xs sm:text-sm font-bold uppercase tracking-wide text-slate-800">
              {schoolData.namaPemda}
            </div>
            <div className="text-xs sm:text-sm font-bold uppercase tracking-wide text-slate-800">
              {schoolData.namaDinas}
            </div>
            <div className="text-base sm:text-xl font-extrabold uppercase text-slate-950 mt-0.5">
              {schoolData.namaSekolah}
            </div>
            <div className="text-[11px] text-slate-600 mt-0.5">
              {schoolData.alamat} • NPSN: {schoolData.npsn} • NSS: {schoolData.nss}
            </div>
            <div className="text-[11px] text-slate-500">{schoolData.telpEmail}</div>
          </div>

          {schoolData.urlLogoSekolah ? (
            <img
              src={schoolData.urlLogoSekolah}
              alt="Logo Sekolah"
              className="w-16 h-16 object-contain"
            />
          ) : (
            <div className="w-14 h-14 rounded-xl bg-slate-100 border border-slate-300 flex items-center justify-center text-slate-400 text-[10px] text-center font-bold">
              LOGO SEKOLAH
            </div>
          )}
        </div>

        {/* Judul Laporan */}
        <div className="text-center space-y-1">
          <h3 className="text-base font-extrabold uppercase text-slate-900">
            {recapMode === 'leger'
              ? 'LEGER REKAPITULASI NILAI AKHIR SEMUA MATA PELAJARAN'
              : 'LAPORAN REKAPITULASI DAN ANALISIS NILAI AKHIR'}
          </h3>
          <p className="text-xs text-slate-600">
            Tahun Pelajaran: <strong>{selectedTahun}</strong> • Kelas:{' '}
            <strong>{selectedClassName}</strong>
            {recapMode === 'by_student' && (
              <>
                {' '}
                • Nama Murid: <strong>{selectedStudentName}</strong>
              </>
            )}
            {recapMode === 'by_subject' && (
              <>
                {' '}
                • Mata Pelajaran: <strong>{selectedSubjectName}</strong>
              </>
            )}
          </p>
          <p className="text-[11px] text-slate-500">
            Komposisi Bobot Nilai: Rata PH ({currentWeights.bobotPh}%) + PTS (
            {currentWeights.bobotPts}%) + PSAS ({currentWeights.bobotPsas}%)
          </p>
        </div>

        {/* Kartu Identitas Murid (Tampil bila memfilter 1 murid tertentu pada mode per murid) */}
        {recapMode === 'by_student' && selectedStudentObj && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs">
            <div>
              <span className="text-slate-500 block text-[11px]">Nama Lengkap Murid</span>
              <span className="font-bold text-slate-900">{selectedStudentObj.nama}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">NIS / NISN</span>
              <span className="font-semibold text-slate-800">
                {selectedStudentObj.nis} / {selectedStudentObj.nisn || '-'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">Jenis Kelamin</span>
              <span className="font-semibold text-slate-800">
                {selectedStudentObj.lp === 'P' ? 'Perempuan (P)' : 'Laki-laki (L)'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">Rombongan Belajar</span>
              <span className="font-semibold text-slate-800">{selectedClassName}</span>
            </div>
          </div>
        )}

        {/* TABEL LEGER NILAI (SEMUA ANAK & SEMUA MAPEL TERDAFTAR) */}
        {recapMode === 'leger' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse border border-slate-300 text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-900 font-bold">
                  <th className="border border-slate-300 py-2 px-2 text-center">No</th>
                  <th className="border border-slate-300 py-2 px-2">NIS</th>
                  <th className="border border-slate-300 py-2 px-2">NISN</th>
                  <th className="border border-slate-300 py-2 px-2.5 min-w-[160px]">
                    Nama Murid
                  </th>
                  <th className="border border-slate-300 py-2 px-1.5 text-center">L/P</th>
                  {legerData.legerSubjects.map((sub) => (
                    <th
                      key={sub.id}
                      className="border border-slate-300 py-2 px-2 text-center min-w-[82px]"
                      title={`${sub.namaMapel} (KKTP: ${sub.kktp})`}
                    >
                      <div className="leading-tight">{sub.namaMapel}</div>
                      <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                        ({sub.kodeMapel} • KKTP {sub.kktp})
                      </div>
                    </th>
                  ))}
                  <th className="border border-slate-300 py-2 px-2 text-center bg-slate-200/70">
                    Jumlah
                  </th>
                  <th className="border border-slate-300 py-2 px-2 text-center bg-indigo-50 text-indigo-950">
                    Rata-Rata
                  </th>
                  <th className="border border-slate-300 py-2 px-2 text-center bg-amber-50 text-amber-950">
                    Peringkat
                  </th>
                  <th className="border border-slate-300 py-2 px-2.5 text-center min-w-[130px]">
                    Keterangan
                  </th>
                </tr>
              </thead>
              <tbody>
                {legerData.rows.map((r, idx) => (
                  <tr key={r.studentId} className="hover:bg-slate-50/70">
                    <td className="border border-slate-300 py-1.5 px-2 text-center">{idx + 1}</td>
                    <td className="border border-slate-300 py-1.5 px-2">{r.nis}</td>
                    <td className="border border-slate-300 py-1.5 px-2">{r.nisn}</td>
                    <td className="border border-slate-300 py-1.5 px-2.5 font-semibold text-slate-900">
                      {r.namaSiswa}
                    </td>
                    <td className="border border-slate-300 py-1.5 px-1.5 text-center">{r.lp}</td>
                    {legerData.legerSubjects.map((sub) => {
                      const val = r.scoresBySubject[sub.id];
                      const isBelowKktp =
                        val !== null && val !== undefined && Number(val) < Number(sub.kktp);
                      return (
                        <td
                          key={sub.id}
                          className={`border border-slate-300 py-1.5 px-2 text-center font-medium ${
                            isBelowKktp ? 'text-rose-700 bg-rose-50/60 font-bold' : ''
                          }`}
                        >
                          {val !== null && val !== undefined ? Math.round(Number(val)) : '-'}
                        </td>
                      );
                    })}
                    <td className="border border-slate-300 py-1.5 px-2 text-center font-semibold bg-slate-50">
                      {r.jumlahNilai ?? '-'}
                    </td>
                    <td className="border border-slate-300 py-1.5 px-2 text-center font-extrabold bg-indigo-50/50 text-indigo-950">
                      {formatOneDecimal(r.rataRata)}
                    </td>
                    <td className="border border-slate-300 py-1.5 px-2 text-center font-extrabold bg-amber-50/50 text-amber-900">
                      {r.peringkat ?? '-'}
                    </td>
                    <td className="border border-slate-300 py-1.5 px-2.5 text-center font-semibold">
                      {r.keterangan}
                    </td>
                  </tr>
                ))}

                {legerData.rows.length === 0 && (
                  <tr>
                    <td
                      colSpan={9 + legerData.legerSubjects.length}
                      className="border border-slate-300 py-8 text-center text-slate-400"
                    >
                      Belum ada murid yang dipetakan pada kelas ini.
                    </td>
                  </tr>
                )}

                {/* 4 Baris Statistik Akhir Setelah Daftar Siswa */}
                {legerData.rows.length > 0 && (
                  <>
                    <tr className="bg-slate-100 font-bold text-slate-900">
                      <td
                        colSpan={5}
                        className="border border-slate-300 py-2 px-2.5 text-right uppercase"
                      >
                        Rata-Rata Nilai
                      </td>
                      {legerData.legerSubjects.map((sub) => (
                        <td
                          key={sub.id}
                          className="border border-slate-300 py-2 px-2 text-center"
                        >
                          {formatOneDecimal(legerData.footerStats.avgBySubject[sub.id])}
                        </td>
                      ))}
                      <td className="border border-slate-300 py-2 px-2 text-center">
                        {formatOneDecimal(legerData.footerStats.avgJumlah)}
                      </td>
                      <td className="border border-slate-300 py-2 px-2 text-center text-indigo-900">
                        {formatOneDecimal(legerData.footerStats.avgOverall)}
                      </td>
                      <td className="border border-slate-300 py-2 px-2 text-center">-</td>
                      <td className="border border-slate-300 py-2 px-2 text-center">-</td>
                    </tr>

                    <tr className="bg-slate-50 font-bold text-slate-900">
                      <td
                        colSpan={5}
                        className="border border-slate-300 py-2 px-2.5 text-right uppercase"
                      >
                        Nilai Tertinggi
                      </td>
                      {legerData.legerSubjects.map((sub) => (
                        <td
                          key={sub.id}
                          className="border border-slate-300 py-2 px-2 text-center"
                        >
                          {legerData.footerStats.maxBySubject[sub.id] ?? '-'}
                        </td>
                      ))}
                      <td className="border border-slate-300 py-2 px-2 text-center">
                        {legerData.footerStats.maxJumlah ?? '-'}
                      </td>
                      <td className="border border-slate-300 py-2 px-2 text-center text-indigo-900">
                        {formatOneDecimal(legerData.footerStats.maxOverall)}
                      </td>
                      <td className="border border-slate-300 py-2 px-2 text-center">-</td>
                      <td className="border border-slate-300 py-2 px-2 text-center">-</td>
                    </tr>

                    <tr className="bg-slate-50 font-bold text-slate-900">
                      <td
                        colSpan={5}
                        className="border border-slate-300 py-2 px-2.5 text-right uppercase"
                      >
                        Nilai Terendah
                      </td>
                      {legerData.legerSubjects.map((sub) => (
                        <td
                          key={sub.id}
                          className="border border-slate-300 py-2 px-2 text-center"
                        >
                          {legerData.footerStats.minBySubject[sub.id] ?? '-'}
                        </td>
                      ))}
                      <td className="border border-slate-300 py-2 px-2 text-center">
                        {legerData.footerStats.minJumlah ?? '-'}
                      </td>
                      <td className="border border-slate-300 py-2 px-2 text-center text-amber-800">
                        {formatOneDecimal(legerData.footerStats.minOverall)}
                      </td>
                      <td className="border border-slate-300 py-2 px-2 text-center">-</td>
                      <td className="border border-slate-300 py-2 px-2 text-center">-</td>
                    </tr>

                    <tr className="bg-slate-50 font-bold text-slate-900">
                      <td
                        colSpan={5}
                        className="border border-slate-300 py-2 px-2.5 text-right uppercase"
                      >
                        Nilai Tertinggi
                      </td>
                      {legerData.legerSubjects.map((sub) => (
                        <td
                          key={sub.id}
                          className="border border-slate-300 py-2 px-2 text-center"
                        >
                          {legerData.footerStats.maxBySubject[sub.id] ?? '-'}
                        </td>
                      ))}
                      <td className="border border-slate-300 py-2 px-2 text-center">
                        {legerData.footerStats.maxJumlah ?? '-'}
                      </td>
                      <td className="border border-slate-300 py-2 px-2 text-center text-indigo-900">
                        {legerData.footerStats.maxOverall ?? '-'}
                      </td>
                      <td className="border border-slate-300 py-2 px-2 text-center">-</td>
                      <td className="border border-slate-300 py-2 px-2 text-center">-</td>
                    </tr>

                    <tr className="bg-slate-50 font-bold text-slate-900">
                      <td
                        colSpan={5}
                        className="border border-slate-300 py-2 px-2.5 text-right uppercase"
                      >
                        Nilai Terendah
                      </td>
                      {legerData.legerSubjects.map((sub) => (
                        <td
                          key={sub.id}
                          className="border border-slate-300 py-2 px-2 text-center"
                        >
                          {legerData.footerStats.minBySubject[sub.id] ?? '-'}
                        </td>
                      ))}
                      <td className="border border-slate-300 py-2 px-2 text-center">
                        {legerData.footerStats.minJumlah ?? '-'}
                      </td>
                      <td className="border border-slate-300 py-2 px-2 text-center text-amber-800">
                        {legerData.footerStats.minOverall ?? '-'}
                      </td>
                      <td className="border border-slate-300 py-2 px-2 text-center">-</td>
                      <td className="border border-slate-300 py-2 px-2 text-center">-</td>
                    </tr>

                    <tr className="bg-emerald-50/80 font-bold text-emerald-950">
                      <td
                        colSpan={5}
                        className="border border-slate-300 py-2 px-2.5 text-right uppercase"
                      >
                        Ketuntasan
                      </td>
                      {legerData.legerSubjects.map((sub) => (
                        <td
                          key={sub.id}
                          className="border border-slate-300 py-2 px-1.5 text-center text-[11px]"
                        >
                          {legerData.footerStats.ketuntasanBySubject[sub.id] ?? '-'}
                        </td>
                      ))}
                      <td className="border border-slate-300 py-2 px-2 text-center">-</td>
                      <td className="border border-slate-300 py-2 px-1.5 text-center text-[11px]">
                        {legerData.footerStats.ketuntasanOverall ?? '-'}
                      </td>
                      <td className="border border-slate-300 py-2 px-2 text-center">-</td>
                      <td className="border border-slate-300 py-2 px-2 text-center">-</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          /* Tabel Rekap Rincian (Mode Berdasarkan Mata Pelajaran / Nama Murid) */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse border border-slate-300 text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-900 font-bold">
                  <th className="border border-slate-300 py-2 px-2 text-center">No</th>
                  <th className="border border-slate-300 py-2 px-2">NIS</th>
                  <th className="border border-slate-300 py-2 px-2.5">Nama Murid</th>
                  <th className="border border-slate-300 py-2 px-2">Kelas</th>
                  <th className="border border-slate-300 py-2 px-2">Mata Pelajaran</th>
                  <th className="border border-slate-300 py-2 px-2 text-center">KKTP</th>
                  <th className="border border-slate-300 py-2 px-2 text-center">Rata PH</th>
                  <th className="border border-slate-300 py-2 px-2 text-center">PTS</th>
                  <th className="border border-slate-300 py-2 px-2 text-center">PSAS</th>
                  <th className="border border-slate-300 py-2 px-2 text-center bg-slate-200">
                    Nilai Akhir
                  </th>
                  <th className="border border-slate-300 py-2 px-2 text-center">Keterangan</th>
                </tr>
              </thead>
              <tbody>
                {reportRows.map((r, idx) => (
                  <tr key={r.key}>
                    <td className="border border-slate-300 py-1.5 px-2 text-center">{idx + 1}</td>
                    <td className="border border-slate-300 py-1.5 px-2">{r.nis}</td>
                    <td className="border border-slate-300 py-1.5 px-2.5 font-semibold">
                      {r.namaSiswa}
                    </td>
                    <td className="border border-slate-300 py-1.5 px-2">{r.namaKelas}</td>
                    <td className="border border-slate-300 py-1.5 px-2">{r.namaMapel}</td>
                    <td className="border border-slate-300 py-1.5 px-2 text-center">{r.kktp}</td>
                    <td className="border border-slate-300 py-1.5 px-2 text-center">
                      {formatOneDecimal(r.rataPh)}
                    </td>
                    <td className="border border-slate-300 py-1.5 px-2 text-center">
                      {r.pts ?? '-'}
                    </td>
                    <td className="border border-slate-300 py-1.5 px-2 text-center">
                      {r.psas ?? '-'}
                    </td>
                    <td className="border border-slate-300 py-1.5 px-2 text-center font-extrabold">
                      {r.nilaiAkhir ?? '-'}
                    </td>
                    <td className="border border-slate-300 py-1.5 px-2 text-center font-semibold">
                      {r.status}
                    </td>
                  </tr>
                ))}
                {reportRows.length === 0 && (
                  <tr>
                    <td
                      colSpan="11"
                      className="border border-slate-300 py-8 text-center text-slate-400"
                    >
                      Belum ada data rekap untuk filter kelas/mata pelajaran ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Ringkasan Analisis & Blok Tanda Tangan */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 text-xs">
          <div className="border border-slate-300 rounded-xl p-3.5 space-y-1">
            <div className="font-bold text-slate-900">Ringkasan Analisis Capaian:</div>
            <div>• Rata-Rata Nilai Akhir: {formatOneDecimal(analytics.avg)}</div>
            <div>
              • Nilai Tertinggi:{' '}
              {recapMode === 'leger' ? formatOneDecimal(analytics.max) : analytics.max} | Nilai
              Terendah: {recapMode === 'leger' ? formatOneDecimal(analytics.min) : analytics.min}
            </div>
            <div>
              • Ketuntasan Klasikal: {analytics.tuntasCount} dari {analytics.total} siswa (
              {analytics.tuntasPct}%)
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-center pt-2">
            <div>
              <div>Mengetahui,</div>
              <div>Kepala Sekolah</div>
              <div className="h-14" />
              <div className="font-bold underline">{schoolData.namaKepsek}</div>
              <div>NIP. {schoolData.nipKepsek}</div>
            </div>
            <div>
              <div>Guru Kelas / Mata Pelajaran</div>
              <div>&nbsp;</div>
              <div className="h-14" />
              <div className="font-bold underline">{currentUser.nama}</div>
              <div>NIP. {currentUser.nip || '-'}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function App() {
  return (
    <SiolaniErrorBoundary>
      <SiolaniMain />
    </SiolaniErrorBoundary>
  );
}

export default App;