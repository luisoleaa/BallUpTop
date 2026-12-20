import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginClient } from "./LoginClient";
import { authAction } from "@/lib/actions/auth";

vi.mock("@/lib/actions/auth", () => ({
  authAction: vi.fn(),
}));

let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useSearchParams: () => searchParams,
}));

const mockedAuthAction = vi.mocked(authAction);

beforeEach(() => {
  searchParams = new URLSearchParams();
  mockedAuthAction.mockReset();
});

describe("LoginClient — sign in / sign up toggle", () => {
  it("starts in sign-in mode with no reason banner", () => {
    render(<LoginClient />);
    expect(
      screen.getByRole("heading", { name: "Welcome back" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });

  it("switches to sign-up mode and back", async () => {
    const user = userEvent.setup();
    render(<LoginClient />);

    await user.click(screen.getByRole("button", { name: "Create an account" }));
    expect(
      screen.getByRole("heading", { name: "Create an account" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Create account" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(
      screen.getByRole("heading", { name: "Welcome back" }),
    ).toBeInTheDocument();
  });
});

describe("LoginClient — reason banners", () => {
  it.each([
    ["rate", "Sign in to rate and review matches."],
    ["lists", "Sign in to save matches to lists."],
    ["follow", "Sign in to follow other fans."],
  ])("shows the %s-specific banner", (reason, expectedText) => {
    searchParams = new URLSearchParams({ reason });
    render(<LoginClient />);
    expect(screen.getByText(expectedText)).toBeInTheDocument();
  });

  it("shows no banner when there's no reason", () => {
    render(<LoginClient />);
    // The subtitle below the heading also starts with "Sign in to...", so
    // this checks for the banner's exact default-reason text specifically
    // rather than a loose substring match.
    expect(
      screen.queryByText("Sign in to see your diary."),
    ).not.toBeInTheDocument();
  });
});

describe("LoginClient — form submission", () => {
  it("submits email/password and a safe `from` as the redirect target", async () => {
    searchParams = new URLSearchParams({
      reason: "rate",
      from: "/matches/123",
    });
    mockedAuthAction.mockResolvedValue({});
    const user = userEvent.setup();
    render(<LoginClient />);

    await user.type(screen.getByPlaceholderText("you@example.com"), "a@b.com");
    await user.type(screen.getByPlaceholderText("••••••••"), "hunter2");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(mockedAuthAction).toHaveBeenCalled());
    const formData = mockedAuthAction.mock.calls[0][1] as FormData;
    expect(formData.get("email")).toBe("a@b.com");
    expect(formData.get("password")).toBe("hunter2");
    expect(formData.get("mode")).toBe("in");
    expect(formData.get("redirectTo")).toBe("/matches/123");
  });

  it("rejects an unsafe `from` and falls back to the reason-based default", async () => {
    searchParams = new URLSearchParams({
      reason: "diary",
      from: "https://evil.example.com",
    });
    mockedAuthAction.mockResolvedValue({});
    const user = userEvent.setup();
    render(<LoginClient />);

    await user.type(screen.getByPlaceholderText("you@example.com"), "a@b.com");
    await user.type(screen.getByPlaceholderText("••••••••"), "hunter2");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(mockedAuthAction).toHaveBeenCalled());
    const formData = mockedAuthAction.mock.calls[0][1] as FormData;
    expect(formData.get("redirectTo")).toBe("/diary");
  });

  it("shows the server-returned error instead of navigating", async () => {
    mockedAuthAction.mockResolvedValue({ error: "Invalid credentials." });
    const user = userEvent.setup();
    render(<LoginClient />);

    await user.type(screen.getByPlaceholderText("you@example.com"), "a@b.com");
    await user.type(screen.getByPlaceholderText("••••••••"), "wrong");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Invalid credentials.")).toBeInTheDocument();
  });

  it("shows a check-your-email screen after signing up, with a way back to sign in", async () => {
    mockedAuthAction.mockResolvedValue({ checkEmail: true });
    const user = userEvent.setup();
    render(<LoginClient />);

    await user.click(screen.getByRole("button", { name: "Create an account" }));
    await user.type(screen.getByPlaceholderText("you@example.com"), "a@b.com");
    await user.type(screen.getByPlaceholderText("••••••••"), "hunter2");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("Check your email")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back to sign in" }));
    expect(
      screen.getByRole("heading", { name: "Welcome back" }),
    ).toBeInTheDocument();
  });
});
