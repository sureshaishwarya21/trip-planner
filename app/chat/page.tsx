import type { Metadata } from "next";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { Muted, Page } from "@/components/ui";
import { APP_NAME } from "@/lib/config";
import { ChatWindow } from "./chat-window";

export const metadata: Metadata = { title: "Chat" };

export default function ChatPage(props: PageProps<"/chat">) {
  return (
    <Page>
      <Header signedIn />
      <Suspense fallback={<Muted>Loading...</Muted>}>
        <Chat {...props} />
      </Suspense>
    </Page>
  );
}

async function Chat({ searchParams }: PageProps<"/chat">) {
  const { group, carried } = await searchParams;
  const groupId = typeof group === "string" && /^[0-9a-f-]{36}$/i.test(group) ? group : null;
  return <ChatWindow appName={APP_NAME} groupId={groupId} carried={carried === "1"} />;
}
