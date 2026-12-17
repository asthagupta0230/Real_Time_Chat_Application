import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import DateSeparator from "../../../components/chat/DateSeparator.jsx";

describe("DateSeparator", () => {
  it("labels messages from today and yesterday", () => {
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);

    const { rerender } = render(<DateSeparator date={today.toISOString()} />);
    expect(screen.getByText("Today")).toBeInTheDocument();

    rerender(<DateSeparator date={yesterday.toISOString()} />);
    expect(screen.getByText("Yesterday")).toBeInTheDocument();
  });
});
