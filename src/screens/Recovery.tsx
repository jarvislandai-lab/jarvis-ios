import { Component, type ReactNode } from 'react'

export class Recovery extends Component<{children:ReactNode}, {failed:boolean}> {
  state = {failed:false}
  static getDerivedStateFromError(){ return {failed:true} }
  render(){
    if(!this.state.failed) return this.props.children
    return <main className="auth-gate-loading" role="alert">
      <h1>JARVIS could not open this view</h1>
      <p>Try reopening the workspace. Saved history will stay on this device.</p>
      <button className="mobile-primary" onClick={()=>location.reload()}>Reopen JARVIS</button>
    </main>
  }
}
