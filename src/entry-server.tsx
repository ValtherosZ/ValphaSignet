import {
  createStartHandler,
  defaultStreamHandler,
} from "@tanstack/react-start/server"
import { createClerkHandler } from "@clerk/tanstack-start/server"

const handler = createStartHandler(defaultStreamHandler)
const clerkHandler = createClerkHandler(handler)

export default clerkHandler
