import { fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import MessageList from "./MessageList.jsx";

const conversation = (messages = [{
  id: "message-visible",
  from: "them",
  text: "Hello",
  createdAt: "2026-12-17T08:00:00.000Z",
  time: "8:00 AM",
}]) => ({
  id: "peer-1",
  name: "Peer",
  messages,
});

function renderList({ isConversationVisible = true, messages, historyLoading = false } = {}) {
  const onMessagesRendered = vi.fn();
  const result = render(
    <MessageList
      chatScrollRef={{ current: null }}
      conversation={conversation(messages)}
      historyError=""
      historyHasMore={false}
      historyLoading={historyLoading}
      loadingOlder={false}
      messageEndRef={{ current: null }}
      isConversationVisible={isConversationVisible}
      onMessagesRendered={onMessagesRendered}
      onLoadOlder={vi.fn()}
      onRetryHistory={vi.fn()}
      typing={false}
    />,
  );
  return { ...result, onMessagesRendered };
}

function mockMessageBounds(rectForId) {
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{ width: 400, height: 400 }]);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function getBounds() {
    if (this.classList?.contains("chat-wallpaper")) {
      return { top: 0, bottom: 400, left: 0, right: 400, width: 400, height: 400 };
    }
    if (this.classList?.contains("message-bubble")) {
      const id = this.closest("[data-message-id]")?.dataset.messageId;
      return rectForId(id);
    }
    return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
  });
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    callback();
    return 1;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
}

afterEach(() => vi.restoreAllMocks());

describe("MessageList read visibility reporting", () => {
  it("reports only message bubbles that are actually inside the scroll viewport", () => {
    mockMessageBounds((id) => id === "message-visible"
      ? { top: 100, bottom: 200, left: 0, right: 300, width: 300, height: 100 }
      : { top: 450, bottom: 550, left: 0, right: 300, width: 300, height: 100 });
    const messages = [
      conversation().messages[0],
      { ...conversation().messages[0], id: "message-offscreen", text: "Not visible" },
    ];
    const { onMessagesRendered } = renderList({ messages });

    expect(onMessagesRendered).toHaveBeenLastCalledWith("peer-1", ["message-visible"]);
  });

  it("reports newly visible messages after the user scrolls", () => {
    let secondMessageTop = 450;
    mockMessageBounds((id) => ({
      top: id === "message-visible" ? 100 : secondMessageTop,
      bottom: id === "message-visible" ? 200 : secondMessageTop + 100,
      left: 0,
      right: 300,
      width: 300,
      height: 100,
    }));
    const messages = [
      conversation().messages[0],
      { ...conversation().messages[0], id: "message-next", text: "Next message" },
    ];
    const { container, onMessagesRendered } = renderList({ messages });

    expect(onMessagesRendered).toHaveBeenLastCalledWith("peer-1", ["message-visible"]);
    secondMessageTop = 250;
    fireEvent.scroll(container.querySelector(".chat-wallpaper"));
    expect(onMessagesRendered).toHaveBeenLastCalledWith("peer-1", ["message-visible", "message-next"]);
  });

  it("reports a long message when enough of its text area is visible even if most is below the viewport", () => {
    mockMessageBounds(() => ({
      top: 350,
      bottom: 1350,
      left: 0,
      right: 300,
      width: 300,
      height: 1000,
    }));
    const messages = [{ ...conversation().messages[0], id: "message-long" }];
    const { onMessagesRendered } = renderList({ messages });

    expect(onMessagesRendered).toHaveBeenLastCalledWith("peer-1", ["message-long"]);
  });

  it("does not report messages when the conversation is hidden or its history is unavailable", () => {
    mockMessageBounds(() => ({ top: 10, bottom: 90, left: 0, right: 300, width: 300, height: 80 }));
    const { onMessagesRendered } = renderList({ isConversationVisible: false });

    expect(onMessagesRendered).toHaveBeenLastCalledWith("peer-1", []);

    const { onMessagesRendered: onLoadingMessagesRendered } = renderList({ historyLoading: true });
    expect(onLoadingMessagesRendered).toHaveBeenLastCalledWith("peer-1", []);
  });
});
