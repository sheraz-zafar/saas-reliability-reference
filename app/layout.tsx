import type {Metadata} from 'next';
import type {ReactNode} from 'react';
import './style.css';
export const metadata:Metadata={title:'SaaS Reliability Reference',description:'A local, reproducible workspace and billing reliability demonstration.'};
export default function Layout({children}:{children:ReactNode}){return <html lang="en"><body>{children}</body></html>;}
