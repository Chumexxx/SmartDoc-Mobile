import { useMe } from '../auth/AuthContext';
import { AdminHome } from './admin';
import { DoctorHome } from './doctor';
import { HospitalHome } from './hospital';
import { PatientHome } from './patient';

/** The Home tab shows each role its own start screen. */
export function Home() {
  const me = useMe();
  if (me.role === 'PATIENT') return <PatientHome />;
  if (me.role === 'DOCTOR') return <DoctorHome />;
  if (me.role === 'ADMIN' || me.role === 'SUPER_ADMIN') return <AdminHome />;
  return <HospitalHome />;
}
