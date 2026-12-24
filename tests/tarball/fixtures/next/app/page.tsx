import { VERSION } from "@cropskit/core/config";
import { ClientVersion } from "./client-version";

export default function Page() {
  return (
    <main data-server-version={VERSION}>
      <ClientVersion />
    </main>
  );
}
