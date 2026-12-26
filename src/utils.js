export const INITIAL_EIC_SUBJECTS = [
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

export const getSemester = (s) => s.semester ?? (s.branchId === 'EIC' ? 3 : null);

// Helper: Timeout wrapper to prevent eternal hanging on network drops
export const withTimeout = (promise, ms = 10000) => {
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
