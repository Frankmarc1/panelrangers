import { initializeApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';

const firebaseConfig = {
  apiKey: 'AIzaSyADiUhMB-HfGVjVf0MTbi4vrWyRs-xee9o',
  authDomain: 'rangers-37359.firebaseapp.com',
  databaseURL: 'https://rangers-37359.firebaseio.com',
  projectId: 'rangers-37359',
  storageBucket: 'rangers-37359.appspot.com',
  messagingSenderId: '785718717495',
  appId: '1:785718717495:web:43ce53febe28acd857e3b2',
  measurementId: 'G-D6JR3SSG7B',
};

const academyQa = process.env.NEXT_PUBLIC_ACADEMY_QA === 'true';
const app = initializeApp(academyQa ? {
  apiKey: 'AIzaSyAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', authDomain: 'demo-academy.firebaseapp.com',
  projectId: 'demo-academy', storageBucket: 'demo-academy.appspot.com', appId: '1:123456789:web:0000000000000000',
} : firebaseConfig);
export const db_client = getFirestore(app);
export const auth_client = getAuth(app);
export const storage_client = getStorage(app);
if (academyQa) {
  connectFirestoreEmulator(db_client, '127.0.0.1', 8186);
  connectAuthEmulator(auth_client, 'http://127.0.0.1:9196', { disableWarnings: true });
  connectStorageEmulator(storage_client, '127.0.0.1', 9296);
  connectFunctionsEmulator(getFunctions(app, 'us-central1'), '127.0.0.1', 5001);
}
