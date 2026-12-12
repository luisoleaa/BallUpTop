import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ListDetailClient } from "./ListDetailClient";
import { deleteListAction, removeFromListAction } from "@/lib/actions/lists";
import { useApp } from "@/lib/app-store";
import type { MatchList } from "@/lib/queries/lists";
import type { Match } from "@/lib/types";

vi.mock("@/lib/actions/lists", () => ({
  deleteListAction: vi.fn(),
  removeFromListAction: vi.fn(),
}));

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
}));

vi.mock("@/lib/app-store", () => ({
  useApp: vi.fn(),
}));

const mockedDeleteListAction = vi.mocked(deleteListAction);
const mockedRemoveFromListAction = vi.mocked(removeFromListAction);
const mockedUseApp = vi.mocked(useApp);
const showToast = vi.fn();

const list: MatchList = {
  id: "list-1",
  userId: "user-1",
  title: "Upsets I called",
  description: null,
  isWatchlist: false,
  createdAt: "2026-01-01T00:00:00Z",
  itemCount: 1,
};

const match: Match = {
  id: "mock-1",
  sport: "nba",
  league: "NBA",
  status: "final",
  a: { name: "Lakers", abbr: "LAL", color: "#552583", score: 110 },
  b: { name: "Celtics", abbr: "BOS", color: "#007A33", score: 102 },
  avg: 8.2,
  logs: 134,
};

beforeEach(() => {
  mockedDeleteListAction.mockReset();
  mockedRemoveFromListAction.mockReset();
  push.mockReset();
  refresh.mockReset();
  showToast.mockReset();
  // @ts-expect-error -- only the fields ListDetailClient actually reads
  mockedUseApp.mockReturnValue({ showToast });
});

describe("ListDetailClient — delete confirmation", () => {
  it("asks for confirmation before deleting, and Cancel backs out without calling the action", async () => {
    const user = userEvent.setup();
    render(<ListDetailClient list={list} items={[]} isOwner />);

    await user.click(screen.getByRole("button", { name: /delete list/i }));
    expect(
      screen.getByText(/delete this list\? this can.t be undone\./i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText(/delete this list\?/i)).not.toBeInTheDocument();
    expect(mockedDeleteListAction).not.toHaveBeenCalled();
  });

  it("deletes and navigates to /lists on success", async () => {
    mockedDeleteListAction.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<ListDetailClient list={list} items={[]} isOwner />);

    await user.click(screen.getByRole("button", { name: /delete list/i }));
    await user.click(screen.getByRole("button", { name: /yes, delete/i }));

    expect(mockedDeleteListAction).toHaveBeenCalledWith("list-1");
    expect(push).toHaveBeenCalledWith("/lists");
  });

  it("shows a toast and stays on the page if deletion fails", async () => {
    mockedDeleteListAction.mockResolvedValue({ error: "Something broke." });
    const user = userEvent.setup();
    render(<ListDetailClient list={list} items={[]} isOwner />);

    await user.click(screen.getByRole("button", { name: /delete list/i }));
    await user.click(screen.getByRole("button", { name: /yes, delete/i }));

    expect(showToast).toHaveBeenCalledWith("Something broke.");
    expect(push).not.toHaveBeenCalled();
  });

  it("never shows a delete control for the system-managed watchlist, even for the owner", () => {
    render(
      <ListDetailClient
        list={{ ...list, isWatchlist: true }}
        items={[]}
        isOwner
      />,
    );
    expect(
      screen.queryByRole("button", { name: /delete list/i }),
    ).not.toBeInTheDocument();
  });

  it("shows no delete control for a non-owner viewing someone else's list", () => {
    render(<ListDetailClient list={list} items={[]} isOwner={false} />);
    expect(
      screen.queryByRole("button", { name: /delete list/i }),
    ).not.toBeInTheDocument();
  });
});

describe("ListDetailClient — removing an item", () => {
  it("refreshes the page after removing a match from the list", async () => {
    mockedRemoveFromListAction.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(
      <ListDetailClient
        list={list}
        items={[{ match, addedAt: "2026-01-01T00:00:00Z" }]}
        isOwner
      />,
    );

    await user.click(screen.getByRole("button", { name: /remove from list/i }));
    expect(mockedRemoveFromListAction).toHaveBeenCalledWith("list-1", "mock-1");
    expect(refresh).toHaveBeenCalled();
  });

  it("shows a toast instead of refreshing when removal fails", async () => {
    mockedRemoveFromListAction.mockResolvedValue({ error: "Nope." });
    const user = userEvent.setup();
    render(
      <ListDetailClient
        list={list}
        items={[{ match, addedAt: "2026-01-01T00:00:00Z" }]}
        isOwner
      />,
    );

    await user.click(screen.getByRole("button", { name: /remove from list/i }));
    expect(showToast).toHaveBeenCalledWith("Nope.");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("hides the remove control for a non-owner", () => {
    render(
      <ListDetailClient
        list={list}
        items={[{ match, addedAt: "2026-01-01T00:00:00Z" }]}
        isOwner={false}
      />,
    );
    expect(
      screen.queryByRole("button", { name: /remove from list/i }),
    ).not.toBeInTheDocument();
  });
});
