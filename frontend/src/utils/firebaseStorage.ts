import { initializeApp, getApps, getApp } from 'firebase/app';
import { getStorage, ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { validatePdfPages } from './pdfValidator';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 'demo_key',
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || 'docxcheck.firebaseapp.com',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'docxcheck',
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || 'docxcheck.appspot.com',
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '123456789',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '1:123456789:web:abcdef',
};

// Initialize Firebase client instance
export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const storage = getStorage(app);

export interface UploadSuccessResponse {
  downloadUrl: string;
  storagePath: string;
  pageCount: number;
  fileName: string;
  fileSizeBytes: number;
}

/**
 * Executes the client-side pdf-lib validation gate before uploading to Firebase Storage.
 * Guaranteed zero network transfer if page count exceeds 5 pages.
 */
export async function uploadPdfWithPageGate(
  file: File,
  onProgress?: (progressPercent: number) => void
): Promise<UploadSuccessResponse> {
  // Step 1: Client-side validation gate
  const validation = await validatePdfPages(file);

  if (!validation.isValid) {
    throw new Error(validation.error);
  }

  // Step 2: Upload to Firebase Storage bucket directly from browser
  const docUniqueId = `doc_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const storagePath = `documents/${docUniqueId}/${file.name}`;
  const storageRef = ref(storage, storagePath);

  const uploadTask = uploadBytesResumable(storageRef, validation.arrayBuffer, {
    contentType: 'application/pdf',
    customMetadata: {
      pageCount: validation.pageCount.toString(),
      verifiedClientSide: 'true',
    },
  });

  return new Promise((resolve, reject) => {
    uploadTask.on(
      'state_changed',
      (snapshot) => {
        const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
        if (onProgress) onProgress(Math.round(progress));
      },
      (error) => reject(error),
      async () => {
        const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
        resolve({
          downloadUrl,
          storagePath,
          pageCount: validation.pageCount,
          fileName: file.name,
          fileSizeBytes: file.size,
        });
      }
    );
  });
}

