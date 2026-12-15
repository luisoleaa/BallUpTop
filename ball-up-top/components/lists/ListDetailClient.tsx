"use client";

// A single list's detail page: title/description, item rows, owner-only
// edit/delete/remove-item controls (also enforced for real by RLS).
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { deleteListAction, removeFromListAction } from "@/lib/actions/lists";
import type { MatchList } from "@/lib/queries/lists";
import type { Match } from "@/lib/types";
import { useApp } from "@/lib/app-store";
import { BackLink } from "../ui/BackLink";
import { Button } from "../ui/Button";
import { Crest } from "../ui/Crest";
import { EmptyState } from "../ui/EmptyState";
import { Icon } from "../ui/Icon";
import { Label } from "../ui/Label";
import { SportChip } from "../ui/SportChip";

export function ListDetailClient({
  list,
  items,
  isOwner,
}: {
  list: MatchList;
  items: { match: Match; addedAt: string }[];
  isOwner: boolean;
}) {
  const router = useRouter();
  const { showToast } = useApp();
  const [deleting, setDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // Entering/leaving confirm mode unmounts the clicked button and mounts a
  // different one in its place -- without this, Cancel would drop focus to
  // <body> for keyboard/screen-reader users. The focus restore has to run
  // from an effect, not directly in Cancel's onClick: setConfirmingDelete
  // is batched, so at the point a synchronous handler would call .focus(),
  // the "Delete list" button hasn't remounted yet and the ref is still null
  // from when it was unmounted on entering confirm mode.
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const wasConfirmingDelete = useRef(false);
  useEffect(() => {
    if (wasConfirmingDelete.current && !confirmingDelete) {
      deleteButtonRef.current?.focus();
    }
    wasConfirmingDelete.current = confirmingDelete;
  }, [confirmingDelete]);

  const handleRemove = async (matchId: string) => {
    const result = await removeFromListAction(list.id, matchId);
    if ("error" in result) showToast(result.error);
    else router.refresh();
  };

  const handleDelete = async () => {
    setDeleting(true);
    const result = await deleteListAction(list.id);
    if ("error" in result) {
      showToast(result.error);
      setDeleting(false);
      return;
    }
    router.push("/lists");
  };

  return (
    <main
      style={{ maxWidth: 760, margin: "0 auto", padding: "36px 28px 80px" }}
    >
      <BackLink href="/lists" />

      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 16,
          marginBottom: 6,
        }}
      >
        <div>
          {list.isWatchlist && (
            <Label
              variant="sub"
              color="var(--accent-strong)"
              style={{ marginBottom: 6 }}
            >
              Watchlist
            </Label>
          )}
          <h1
            style={{
              fontSize: 28,
              fontWeight: 800,
              letterSpacing: -1,
              margin: 0,
              color: "var(--text)",
            }}
          >
            {list.title}
          </h1>
          {list.description && (
            <p
              style={{
                color: "var(--text-muted)",
                fontSize: 15,
                margin: "8px 0 0",
                lineHeight: 1.5,
              }}
            >
              {list.description}
            </p>
          )}
        </div>
        {isOwner &&
          !list.isWatchlist &&
          (!confirmingDelete ? (
            <Button
              ref={deleteButtonRef}
              variant="ghost"
              size="sm"
              onClick={() => setConfirmingDelete(true)}
              icon={
                <Icon name="trash" size={15} stroke="var(--accent-strong)" />
              }
            >
              Delete list
            </Button>
          ) : (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 10,
                alignItems: "flex-end",
              }}
            >
              <p
                style={{
                  fontSize: 12.5,
                  color: "var(--text-muted)",
                  margin: 0,
                  textAlign: "right",
                }}
              >
                Delete this list? This can&rsquo;t be undone.
              </p>
              <div style={{ display: "flex", gap: 8 }}>
                <Button
                  autoFocus
                  size="sm"
                  disabled={deleting}
                  onClick={handleDelete}
                  style={{ background: "#ff6b6b", color: "#fff" }}
                >
                  {deleting ? "Deleting…" : "Yes, delete"}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={deleting}
                  onClick={() => setConfirmingDelete(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ))}
      </div>

      <div style={{ marginTop: 26 }}>
        {items.length === 0 ? (
          <EmptyState
            image="/Wilt-100-ASCII.png"
            imageWidth={890}
            imageHeight={1116}
            alt="ASCII-art portrait of Wilt Chamberlain"
            title="No matches in this list yet."
          />
        ) : (
          items.map(({ match: m }) => (
            <div
              key={m.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
                borderBottom: "1px solid var(--border)",
                padding: "16px 0",
              }}
            >
              <Link
                href={`/matches/${m.id}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 16,
                  flex: 1,
                  minWidth: 0,
                  textDecoration: "none",
                }}
              >
                <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  <Crest side={m.a} size={34} />
                  <Crest side={m.b} size={34} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 10 }}
                  >
                    <span
                      style={{
                        fontWeight: 700,
                        fontSize: 15,
                        color: "var(--text)",
                      }}
                    >
                      {m.a.abbr} v {m.b.abbr}
                    </span>
                    <SportChip sport={m.sport} muted />
                  </div>
                </div>
              </Link>
              {isOwner && (
                <button
                  onClick={() => handleRemove(m.id)}
                  aria-label="Remove from list"
                  style={{
                    border: "none",
                    background: "transparent",
                    cursor: "pointer",
                    padding: 6,
                    flexShrink: 0,
                  }}
                >
                  <Icon name="trash" size={16} stroke="var(--text-faint)" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </main>
  );
}
