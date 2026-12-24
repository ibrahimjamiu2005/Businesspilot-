import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCheck,
  CreditCard,
  Info,
  PackageX,
} from 'lucide-react';
import type { NavSection, NotificationItem } from '../types';

interface NotificationsViewProps {
  notifications: NotificationItem[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onNavigate: (section: NavSection) => void;
}

export function NotificationsView({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onNavigate,
}: NotificationsViewProps) {
  const [filter, setFilter] = useState<'all' | 'unread' | 'read' | 'alerts'>('all');

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === 'unread') return !n.read;
      if (filter === 'read') return n.read;
      if (filter === 'alerts') return n.severity !== 'info';
      return true;
    });
  }, [notifications, filter]);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const readCount = notifications.filter((n) => n.read).length;

  const iconFor = (cat: NotificationItem['category']) => {
    switch (cat) {
      case 'low_stock':
        return PackageX;
      case 'expiring':
      case 'payment':
        return AlertTriangle;
      case 'appointment':
        return CalendarClock;
      case 'subscription':
        return CreditCard;
      default:
        return Info;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#14233C] dark:text-[#F2EFE6]">
            Notifications
          </h1>
          <p className="text-sm text-[#4B5E7B] dark:text-[#9FB0CC] mt-1">
            All notifications are saved permanently ({notifications.length} total) — marking as read never deletes them.
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3.5 py-2 text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/50 dark:hover:bg-[#1a2b49]"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Mark all read ({unreadCount})
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { key: 'all', label: `All (${notifications.length})` },
            { key: 'unread', label: `Unread (${unreadCount})` },
            { key: 'read', label: `Read (${readCount})` },
            { key: 'alerts', label: 'Alerts' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === tab.key
                ? 'bg-[#1D3B6E] text-white'
                : 'border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] divide-y divide-[#F0EBD8] dark:divide-[#1E2E4A]">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <Bell className="w-8 h-8 mx-auto text-[#9FB0CC] mb-2" />
            <p className="text-sm font-medium text-[#14233C] dark:text-[#F2EFE6]">
              {filter === 'read' ? 'No read notifications yet' : 'You’re all caught up'}
            </p>
            <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-1">
              Alerts appear and stay saved here when inventory drops, balances are due, or activities happen.
            </p>
          </div>
        ) : (
          filtered.map((item) => {
            const Icon = iconFor(item.category);
            return (
              <div
                key={item.id}
                className={`p-4 flex items-start gap-3 transition-colors ${
                  item.read ? 'bg-white dark:bg-[#121F35]' : 'bg-[#FBF0C4]/25 dark:bg-[#1D3B6E]/20'
                }`}
              >
                <div
                  className={`mt-0.5 rounded-md p-2 shrink-0 ${
                    item.severity === 'danger'
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400'
                      : item.severity === 'warning'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'bg-[#EBF1FA] text-[#1D3B6E] dark:bg-[#1a2b49] dark:text-[#F5D77A]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <h3 className="text-sm font-semibold text-[#14233C] dark:text-[#F2EFE6] truncate">
                        {item.title}
                      </h3>
                      {item.read ? (
                        <span className="text-[10px] font-medium text-[#4B5E7B] dark:text-[#9FB0CC] bg-[#FAF7EE] dark:bg-[#0B1424] border border-[#E6DFC8] dark:border-[#233554] rounded px-1.5 py-0.5 shrink-0">
                          Read
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-[#8A6100] dark:text-[#F5D77A] bg-[#FBF0C4] dark:bg-[#2A2616] rounded px-1.5 py-0.5 shrink-0">
                          New
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC] shrink-0">
                      {item.createdAt.slice(0, 10)}
                    </span>
                  </div>
                  <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-0.5">
                    {item.message}
                  </p>
                  <div className="mt-2 flex items-center gap-3 text-xs">
                    {item.targetSection && (
                      <button
                        type="button"
                        onClick={() => {
                          onMarkRead(item.id);
                          onNavigate(item.targetSection!);
                        }}
                        className="font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
                      >
                        Open section
                      </button>
                    )}
                    {!item.read && (
                      <button
                        type="button"
                        onClick={() => onMarkRead(item.id)}
                        className="text-[#4B5E7B] dark:text-[#9FB0CC] hover:underline"
                      >
                        Mark read (keep saved)
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
