import { Component } from "react";
export default class ChatRenderBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error("Chat render failed", error, info); }
  render() {
    if (!this.state.error) return this.props.children;
    return <div role="alert" style={{padding: 24, margin: "auto", maxWidth: 480}}><h2>Could not open this conversation</h2><p>{this.state.error.message}</p><button onClick={() => this.setState({error:null})}>Retry</button> <button onClick={this.props.onBack}>Back to chats</button></div>;
  }
}
