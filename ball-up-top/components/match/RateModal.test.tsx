import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RateModal } from "./RateModal";
import type { Match } from "@/lib/types";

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

describe("RateModal — new rating", () => {
  it("disables Save until a rating is picked, then saves rating/live/tags/review together", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<RateModal match={match} onClose={vi.fn()} onSave={onSave} />);

    expect(
      screen.getByRole("button", { name: /save to diary/i }),
    ).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "8.0" }));
    await user.click(
      screen.getByRole("button", { name: /watched this one live/i }),
    );
    await user.click(screen.getByRole("button", { name: "Comeback" }));
    await user.type(
      screen.getByPlaceholderText(/add a review/i),
      "What a game.",
    );

    const saveButton = screen.getByRole("button", { name: /save to diary/i });
    expect(saveButton).not.toBeDisabled();
    await user.click(saveButton);

    expect(onSave).toHaveBeenCalledWith({
      rating: 8,
      live: true,
      tags: ["Comeback"],
      review: "What a game.",
    });
  });

  it("has no delete button when there's nothing existing to delete", () => {
    render(<RateModal match={match} onClose={vi.fn()} onSave={vi.fn()} />);
    expect(
      screen.queryByRole("button", { name: /remove rating/i }),
    ).not.toBeInTheDocument();
  });

  it("calls onClose after the close transition once the Close button is clicked", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<RateModal match={match} onClose={onClose} onSave={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).not.toHaveBeenCalled(); // transition hasn't finished yet

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});

describe("RateModal — editing an existing rating", () => {
  const existing = {
    rating: 6.5,
    live: true,
    tags: ["Blowout"],
    review: "Rough one.",
  };

  it("pre-fills from the existing log and labels the button as an update", () => {
    render(
      <RateModal
        match={match}
        existing={existing}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByText("6.5")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Rough one.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /update rating/i }),
    ).toBeInTheDocument();
  });

  it("calls onDelete when Remove rating is clicked", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    render(
      <RateModal
        match={match}
        existing={existing}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onDelete={onDelete}
      />,
    );

    await user.click(screen.getByRole("button", { name: /remove rating/i }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("disables Save and Remove while saving/deleting are in flight", () => {
    render(
      <RateModal
        match={match}
        existing={existing}
        saving
        deleting
        onClose={vi.fn()}
        onSave={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: /saving/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /removing/i })).toBeDisabled();
  });
});
