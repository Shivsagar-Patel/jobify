import type { Metadata } from 'next';
import './globals.css';
import { Toaster } from 'sonner';
export const metadata: Metadata = { title: 'Jobify — Find work that moves you forward', description: 'Discover opportunities that match your skills, passion and career goals.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}<Toaster position="top-right" richColors /></body></html>; }
