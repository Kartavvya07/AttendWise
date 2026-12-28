import { Menu } from '@base-ui/react/menu';
import { Ban, Check, Ellipsis, Pencil, Trash2, X } from 'lucide-react';

export function ClassMenu({name, confirming, edit, remove, attendance}: {
  name: string; confirming: boolean; edit: () => void; remove: () => void;
  attendance?: { cancelled: boolean; mark: (status: 'Present' | 'Absent' | 'Cancelled') => void };
}) {
  return <Menu.Root>
    <Menu.Trigger aria-label={`Class options for ${name}`} className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-muted">
      <Ellipsis className="size-5" />
    </Menu.Trigger>
    <Menu.Portal>
      <Menu.Positioner align="end" sideOffset={4} className="z-50">
        <Menu.Popup className="min-w-48 rounded-xl border bg-card p-1.5 shadow-lg">
          {attendance && (attendance.cancelled ? <>
            <Menu.Item className="menu-option" onClick={() => attendance.mark('Present')}><Check />Mark present</Menu.Item>
            <Menu.Item className="menu-option" onClick={() => attendance.mark('Absent')}><X />Mark absent</Menu.Item>
          </> : (
            <Menu.Item className="menu-option" onClick={() => attendance.mark('Cancelled')}><Ban />Mark cancelled</Menu.Item>
          ))}
          <Menu.Item className="menu-option" onClick={edit}><Pencil />{attendance ? 'Edit' : 'Edit class'}</Menu.Item>
          <Menu.Item className="menu-option text-rose-800" closeOnClick={confirming} onClick={remove}>
            <Trash2 />{confirming ? 'Confirm removal' : attendance ? 'Remove' : 'Delete class'}
          </Menu.Item>
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  </Menu.Root>;
}
