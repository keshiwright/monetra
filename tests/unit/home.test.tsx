import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import HomePage from "../../src/app/page";

vi.mock("../../src/app/(auth)/email-link", () => ({ EmailLink: () => null }));

test("the landing page renders the app heading", () => {
  const markup = renderToStaticMarkup(<HomePage />);

  expect(markup).toMatch(/<h1\b[^>]*>Universal Budgeting<\/h1>/);
});
