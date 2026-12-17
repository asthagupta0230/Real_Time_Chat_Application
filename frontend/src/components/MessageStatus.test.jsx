import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import MessageStatus from "./MessageStatus.jsx";

describe("MessageStatus", () => {
  it("shows a delivered but unread message as double grey ticks", () => {
    render(<MessageStatus message={{ from: "me", delivered: true, read: false }} />);

    expect(screen.getByLabelText("Delivered")).toHaveClass("text-slate-400");
  });

  it("shows blue ticks only after the message is read", () => {
    render(<MessageStatus message={{ from: "me", delivered: true, read: true }} />);

    expect(screen.getByLabelText("Read")).toHaveClass("text-sky-500");
  });
});
