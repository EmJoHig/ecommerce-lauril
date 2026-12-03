import Link from "next/link";

const icons = {
  edit: <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L9 17l-4 1 1-4Z" />,
  view: <><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z" /><circle cx="12" cy="12" r="2.5" /></>,
  external: <path d="M13 4h7v7m0-7-10 10m0-9H5v14h14v-5" />,
  activate: <><circle cx="12" cy="12" r="8" /><path d="m8.5 12 2.5 2.5 4.5-5" /></>,
  deactivate: <><circle cx="12" cy="12" r="8" /><path d="M8.5 12h7" /></>,
  delete: <path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 3v7m4-7v7" />,
};

type Icon = keyof typeof icons;

function ActionIcon({ icon }: { icon: Icon }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{icons[icon]}</svg>;
}

export function AdminActionLink({ href, icon, label, target }: { href: string; icon: Icon; label: string; target?: string }) {
  return <Link className="admin-action-icon" href={href} aria-label={label} title={label} target={target}><ActionIcon icon={icon} /></Link>;
}

export function AdminActionButton({ icon, label, name, value }: { icon: Icon; label: string; name?: string; value?: string }) {
  return <button className={`admin-action-icon${icon === "delete" ? " admin-action-icon--danger" : ""}`} type="submit" aria-label={label} title={label} name={name} value={value}><ActionIcon icon={icon} /></button>;
}
