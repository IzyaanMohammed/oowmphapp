"use client";

import { useEffect, useState } from "react";
import { Bell, Megaphone, CalendarCheck, Check } from "lucide-react";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { getBulletins, getSessions } from "@/app/actions";
import { format, formatDistanceToNow } from "date-fns";
import { useAuth } from "@/context/auth-context";

type NotificationDetail = { label: string; value: string };
type CombinedNotification = {
  id: string;
  type: "bulletin" | "booking";
  title: string;
  createdAt: Date;
  details: NotificationDetail[];
};

export function NotificationIcon() {
  const [notifications, setNotifications] = useState<CombinedNotification[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());
  const [hasLoadedReadIds, setHasLoadedReadIds] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const { user, role } = useAuth();
  const storageKey = user?.notificationViewerId
    ? `mph_notifications_read_${role ?? "user"}_${user.notificationViewerId}`
    : null;

  useEffect(() => {
    if (!storageKey) {
      setReadIds(new Set());
      setHasLoadedReadIds(true);
      return;
    }
    setHasLoadedReadIds(false);
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || "[]");
      setReadIds(new Set(Array.isArray(stored) ? stored : []));
    } catch {
      setReadIds(new Set());
    }
    setHasLoadedReadIds(true);
    const syncReadIds = (event: StorageEvent) => {
      if (event.key !== storageKey) return;
      try {
        const stored = JSON.parse(event.newValue || "[]");
        setReadIds(new Set(Array.isArray(stored) ? stored : []));
      } catch {
        setReadIds(new Set());
      }
    };
    window.addEventListener("storage", syncReadIds);
    return () => window.removeEventListener("storage", syncReadIds);
  }, [storageKey]);

  useEffect(() => {
    let active = true;
    const fetchAll = async () => {
      try {
        const [bulletins, sessions] = await Promise.all([getBulletins(), getSessions()]);
        const combined: CombinedNotification[] = [
          ...bulletins.map((bulletin: any) => ({
            id: `bulletin-${bulletin.id}`,
            type: "bulletin" as const,
            title: bulletin.title,
            createdAt: new Date(bulletin.createdAt || bulletin.updatedAt || Date.now()),
            details: [
              { label: "Announcement", value: bulletin.message || "No message provided." },
              { label: "Posted by", value: bulletin.authorName || "Staff" },
            ],
          })),
          ...sessions.map((session: any) => ({
            id: `booking-${session.id}`,
            type: "booking" as const,
            title: session.programName || "Booking",
            createdAt: new Date(session.createdAt || session.date),
            details: [
              { label: "Date", value: format(new Date(session.date), "PPP") },
              { label: "Time", value: `${session.startTime} – ${session.endTime}` },
              { label: "Teacher", value: session.teacherName || "Not specified" },
              { label: "Booked by", value: session.bookedByName || session.teacherName || "Not specified" },
              { label: "Details", value: session.notes?.trim() || "No additional details provided." },
            ],
          })),
        ].sort((first, second) => second.createdAt.getTime() - first.createdAt.getTime());

        if (active) setNotifications(combined);
      } catch (error) {
        console.error("Notification sync error:", error);
      }
    };

    void fetchAll();
    const interval = setInterval(fetchAll, 15000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  const markAsRead = (notificationId: string) => {
    setReadIds((current) => {
      const next = new Set(current);
      next.add(notificationId);
      try {
        if (storageKey) localStorage.setItem(storageKey, JSON.stringify([...next]));
      } catch {
        // Keep the read marker in memory if browser storage is unavailable.
      }
      return next;
    });
  };

  const unreadCount = hasLoadedReadIds
    ? notifications.filter((notification) => !readIds.has(notification.id)).length
    : 0;

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Open notifications"
        onClick={() => setIsOpen(true)}
        className="relative hover:bg-primary/10 transition-colors h-10 w-10 rounded-xl"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <Badge className="absolute -top-1 -right-1 h-5 min-w-5 flex items-center justify-center p-0 bg-primary text-white border-2 border-background">
            {unreadCount}
          </Badge>
        )}
      </Button>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">Notifications ({notifications.length})</DialogTitle>
            <DialogDescription>
              Full booking and announcement details. Read status syncs across tabs in this browser profile; notifications remain visible in every profile.
            </DialogDescription>
          </DialogHeader>

          {notifications.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">No notifications yet.</div>
          ) : (
            <div className="space-y-3">
              {notifications.map((notification) => {
                const isRead = readIds.has(notification.id);
                return (
                  <article
                    key={notification.id}
                    onClick={() => markAsRead(notification.id)}
                    className={`cursor-pointer rounded-xl border p-4 ${isRead ? "border-border bg-card" : "border-primary/30 bg-primary/[0.03]"}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className={`mt-0.5 rounded-lg p-2 ${notification.type === "bulletin" ? "bg-primary/10 text-primary" : "bg-green-500/10 text-green-600"}`}>
                          {notification.type === "bulletin" ? <Megaphone className="h-4 w-4" /> : <CalendarCheck className="h-4 w-4" />}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-semibold">{notification.title}</h3>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {notification.type === "bulletin" ? "Announcement" : "Booking"} · {formatDistanceToNow(notification.createdAt, { addSuffix: true })}
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isRead}
                        onClick={() => markAsRead(notification.id)}
                        className="shrink-0"
                      >
                        <Check className="mr-1.5 h-4 w-4" />
                        {isRead ? "Read" : "Mark read"}
                      </Button>
                    </div>

                    <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                      {notification.details.map((detail) => (
                        <div key={detail.label} className="min-w-0 rounded-lg bg-muted/50 p-3">
                          <dt className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{detail.label}</dt>
                          <dd className="mt-1 whitespace-pre-wrap break-words text-sm">{detail.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </article>
                );
              })}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
