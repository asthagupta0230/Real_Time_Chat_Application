import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AppDialogs from "./AppDialogs.jsx";

function renderDialog(modal, overrides = {}) {
  const props = {
    modal,
    activeConversation: { name: "Alex" },
    user: { id: "user-1", username: "Jamie", email: "jamie@example.com" },
    userInitial: "J",
    contactId: "",
    contactNote: "",
    contactError: "",
    isAddingContact: false,
    contactName: "Alex",
    onClose: vi.fn(),
    onContactIdChange: vi.fn(),
    onContactNoteChange: vi.fn(),
    onAddContact: vi.fn((event) => event.preventDefault()),
    onContactNameChange: vi.fn(),
    onRenameContact: vi.fn((event) => event.preventDefault()),
    onRemoveContact: vi.fn(),
    onCopyUserId: vi.fn(),
    onLogout: vi.fn(),
    ...overrides,
  };
  return { ...render(<AppDialogs {...props} />), props };
}

describe("AppDialogs", () => {
  it("renders no dialog when no modal is active", () => {
    renderDialog(null);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("forwards add-contact form changes and submission", () => {
    const { props } = renderDialog("add-contact");

    fireEvent.change(screen.getByLabelText("Account UUID"), { target: { value: "peer-id" } });
    fireEvent.change(screen.getByLabelText(/Relationship/), { target: { value: "Friend" } });
    fireEvent.submit(screen.getByRole("button", { name: /Load conversation/ }).closest("form"));

    expect(props.onContactIdChange).toHaveBeenCalledWith("peer-id");
    expect(props.onContactNoteChange).toHaveBeenCalledWith("Friend");
    expect(props.onAddContact).toHaveBeenCalledOnce();
  });

  it("forwards rename, remove, profile-copy, and logout actions", () => {
    const { props, rerender } = renderDialog("rename-contact");

    fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "Alex R." } });
    fireEvent.submit(screen.getByLabelText("Display name").closest("form"));
    expect(props.onContactNameChange).toHaveBeenCalledWith("Alex R.");
    expect(props.onRenameContact).toHaveBeenCalledOnce();

    rerender(<AppDialogs {...props} modal="remove-contact" />);
    fireEvent.click(screen.getByRole("button", { name: "Remove contact" }));
    expect(props.onRemoveContact).toHaveBeenCalledOnce();

    rerender(<AppDialogs {...props} modal="profile" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy UUID" }));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(props.onCopyUserId).toHaveBeenCalledOnce();
    expect(props.onLogout).toHaveBeenCalledOnce();
  });
});
